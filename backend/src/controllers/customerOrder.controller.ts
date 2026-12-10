import type { Request, Response } from "express";
import mongoose from "mongoose";
import { ACTIVE_STATUSES, Order, type IOrder } from "../models/Order.js";
import { Restaurant } from "../models/Restaurant.js";
import { Review } from "../models/Review.js";
import { User } from "../models/User.js";
import {
  clockTimePk,
  isRestaurantOpen,
  isTemporarilyClosedNow,
} from "../utils/openingHours.js";
import { generateOrderNumber } from "../utils/orderNumber.js";
import {
  buildOrderItems,
  OrderError,
  seatsInUse,
} from "../utils/orderPricing.js";
import {
  cancelOrderSchema,
  createOrderSchema,
  listMyOrdersSchema,
} from "../validators/order.validators.js";

import { deliveryFeeFor } from "../utils/deliveryFee.js";
import { distanceKm, formatKm } from "../utils/geo.js";
import {
  notifyNewOrder,
  notifyOrderCancelled,
} from "../utils/orderNotifications.js";
import { emitOrderEvent } from "../utils/realtime.js";
import { rebuildOrderLines } from "../utils/reorder.js";

const firstIssue = (error: { issues: { message: string }[] }) =>
  error.issues[0]?.message ?? "Invalid input";

const SERVICE_LABEL = {
  dineIn: "Dine-in",
  takeaway: "Takeaway",
  delivery: "Delivery",
} as const;

const findMyOrderOr404 = async (req: Request, res: Response) => {
  const id = String(req.params.id);
  if (!mongoose.isValidObjectId(id)) {
    res.status(400).json({ message: "Invalid order id" });
    return null;
  }
  const order = await Order.findOne({ _id: id, customerId: req.user!._id });
  if (!order) res.status(404).json({ message: "Order not found" });
  return order;
};

const TAKEAWAY_MAX_KM = Number(process.env.TAKEAWAY_MAX_KM) || 60;
const MAX_ACTIVE_ORDERS = Number(process.env.MAX_ACTIVE_ORDERS) || 3;

/** POST /api/orders — place an order (cash only) */
export const createOrder = async (req: Request, res: Response) => {
  const parsed = createOrderSchema.safeParse(req.body);
  if (!parsed.success)
    return res.status(400).json({ message: firstIssue(parsed.error) });
  const input = parsed.data;
  const customer = req.user!;
  if (input.clientRequestId) {
    const existing = await Order.findOne({
      customerId: customer._id,
      clientRequestId: input.clientRequestId,
    });
    if (existing) return res.status(200).json({ order: existing });
  }
  const activeCount = await Order.countDocuments({
    customerId: customer._id,
    status: { $in: ACTIVE_STATUSES },
  });
  if (activeCount >= MAX_ACTIVE_ORDERS) {
    return res.status(429).json({
      message: `You already have ${activeCount} orders in progress. Please wait until one is completed before placing another.`,
    });
  }
  const [restaurant, hasManager] = await Promise.all([
    Restaurant.findOne({ _id: input.restaurantId, isActive: true }),
    User.exists({
      role: "manager",
      isActive: true,
      restaurantId: input.restaurantId,
    }),
  ]);
  if (!restaurant || !hasManager) {
    return res
      .status(404)
      .json({ message: "This restaurant isn't taking orders right now" });
  }
  if (!isRestaurantOpen(restaurant)) {
    const backAt =
      isTemporarilyClosedNow(restaurant) && restaurant.reopensAt
        ? ` · back at ${clockTimePk(restaurant.reopensAt)}`
        : "";
    return res
      .status(409)
      .json({ message: `${restaurant.name} is closed right now${backAt}` });
  }
  if (!restaurant.services[input.type]) {
    return res.status(409).json({
      message: `${restaurant.name} doesn't offer ${SERVICE_LABEL[input.type]}`,
    });
  }
  let deliveryDistance: number | undefined;
  const coords = restaurant.location?.coordinates; // [lng, lat]
  if (input.type === "delivery" && coords) {
    const at = input.delivery?.location;
    if (!at) {
      return res.status(400).json({
        message:
          'Tap "Use my current location" so we can check the delivery distance',
      });
    }
    deliveryDistance = distanceKm(at, { lat: coords[1], lng: coords[0] });
    if (deliveryDistance > restaurant.deliveryRadiusKm) {
      return res.status(409).json({
        message: `You're ${formatKm(deliveryDistance)} away. ${restaurant.name} delivers within ${restaurant.deliveryRadiusKm} km. Try Takeaway?`,
      });
    }
  }
  if (input.type === "takeaway" && coords && input.here) {
    const pickupKm = distanceKm(input.here, { lat: coords[1], lng: coords[0] });
    if (pickupKm > TAKEAWAY_MAX_KM) {
      return res.status(409).json({
        message: `You're ${formatKm(pickupKm)} from ${restaurant.name}. Takeaway is only for customers within ${TAKEAWAY_MAX_KM} km.`,
      });
    }
  }
  try {
    const { items, subtotal } = await buildOrderItems(
      restaurant.id,
      input.items,
    );

    if (restaurant.minOrder > 0 && subtotal < restaurant.minOrder) {
      return res
        .status(409)
        .json({ message: `Minimum order is Rs ${restaurant.minOrder}` });
    }

    if (input.type === "dineIn" && input.dineIn) {
      const free =
        restaurant.seatingCapacity - (await seatsInUse(restaurant._id));
      if (input.dineIn.partySize > free) {
        return res.status(409).json({
          message:
            free > 0
              ? `Only ${free} seat${free === 1 ? "" : "s"} free right now`
              : "No seats are free right now. Try Takeaway?",
        });
      }
    }

    const tax = Math.round((subtotal * restaurant.taxRate) / 100);
    const deliveryFee =
      input.type === "delivery"
        ? deliveryFeeFor(
            restaurant.deliveryFee,
            restaurant.deliveryFeePerKm ?? 0,
            deliveryDistance,
          )
        : 0;

    const data: IOrder = {
      orderNumber: generateOrderNumber(restaurant.name),
      customerId: customer._id,
      restaurantId: restaurant._id,
      restaurantName: restaurant.name,
      type: input.type,
      items,
      subtotal,
      tax,
      taxRate: restaurant.taxRate,
      deliveryFee,
      total: subtotal + tax + deliveryFee,
      customerName:
        `${customer.firstName ?? ""} ${customer.lastName ?? ""}`.trim() ||
        "Customer",
      paymentMethod: "cash",
      paymentStatus: "unpaid",
      status: "pending",
      statusHistory: [{ status: "pending", at: new Date(), by: customer._id }],
    };
    if (customer.phone) data.customerPhone = customer.phone;
    if (input.note) data.note = input.note;
    if (input.clientRequestId) data.clientRequestId = input.clientRequestId;
    if (input.type === "delivery" && input.delivery) {
      const { area, instructions, location, ...rest } = input.delivery;
      data.delivery = {
        ...rest,
        ...(area && { area }),
        ...(instructions && { instructions }),
        ...(location && { location }),
        ...(deliveryDistance !== undefined && {
          distanceKm: Math.round(deliveryDistance * 10) / 10,
        }),
      };
    }
    if (input.type === "dineIn" && input.dineIn) {
      data.dineIn = { partySize: input.dineIn.partySize, seatsReserved: false };
    }

    // A clash on the 6-letter code is very unlikely; retry a few times just in case
    for (let attempt = 0; ; attempt++) {
      try {
        const order = await new Order(data).save();
        void notifyNewOrder(order);
        emitOrderEvent("order:new", order);
        return res.status(201).json({ order });
      } catch (error) {
        const err = error as {
          code?: number;
          keyPattern?: Record<string, unknown>;
        };
       
        if (
          err.code === 11000 &&
          err.keyPattern?.clientRequestId &&
          input.clientRequestId
        ) {
          const existing = await Order.findOne({
            customerId: customer._id,
            clientRequestId: input.clientRequestId,
          });
          if (existing) return res.status(200).json({ order: existing });
        }
        const duplicate = err.code === 11000;
        if (!duplicate || attempt >= 4) throw error;
        data.orderNumber = generateOrderNumber(restaurant.name);
      }
    }
  } catch (error) {
    if (error instanceof OrderError)
      return res.status(error.status).json({ message: error.message });
    throw error;
  }
};

/** GET /api/orders?status=active|past|all&page= — the customer's orders, newest first */
export const listMyOrders = async (req: Request, res: Response) => {
  const parsed = listMyOrdersSchema.safeParse(req.query);
  if (!parsed.success)
    return res.status(400).json({ message: firstIssue(parsed.error) });
  const { status, page, limit } = parsed.data;

  const filter: Record<string, unknown> = { customerId: req.user!._id };
  if (status === "active") filter.status = { $in: ACTIVE_STATUSES };
  if (status === "past") filter.status = { $nin: ACTIVE_STATUSES };

  const [orders, total] = await Promise.all([
    Order.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Order.countDocuments(filter),
  ]);

  const reviewed = new Set(
    (
      await Review.find({
        orderId: { $in: orders.map((o) => o._id) },
      }).distinct("orderId")
    ).map(String),
  );

  res.json({
    orders: orders.map((o) => ({
      ...o.toJSON(),
      reviewed: reviewed.has(String(o._id)),
    })),
    total,
    page,
    pages: Math.max(1, Math.ceil(total / limit)),
  });
};

/** GET /api/orders/:id */
export const getMyOrder = async (req: Request, res: Response) => {
  const order = await findMyOrderOr404(req, res);
  if (!order) return;
  res.json({ order });
};

/** PATCH /api/orders/:id/cancel   { reason? } — only while the restaurant hasn't accepted it */

export const cancelMyOrder = async (req: Request, res: Response) => {
  const parsed = cancelOrderSchema.safeParse(req.body ?? {});
  if (!parsed.success)
    return res.status(400).json({ message: firstIssue(parsed.error) });

  const order = await findMyOrderOr404(req, res);
  if (!order) return;

  const set: Record<string, unknown> = {
    status: "cancelled",
    cancelledBy: "customer",
  };
  if (parsed.data.reason) set.cancelReason = parsed.data.reason;

  // Cancel ONLY if it's still pending right now (the manager may have just accepted it)
  const updated = await Order.findOneAndUpdate(
    { _id: order._id, customerId: req.user!._id, status: "pending" },
    {
      $set: set,
      $push: {
        statusHistory: {
          status: "cancelled",
          at: new Date(),
          by: req.user!._id,
        },
      },
    },
    { new: true, runValidators: true },
  );

  if (!updated) {
    return res.status(409).json({
      message:
        "The restaurant has already accepted this order. Please call them to cancel.",
    });
  }

  void notifyOrderCancelled(updated);
  emitOrderEvent("order:updated", updated);
  res.json({ message: "Order cancelled", order: updated });
};

/** GET /api/orders/:id/reorder — the old order rebuilt as a cart, from today's menu */
export const reorderPreview = async (req: Request, res: Response) => {
  const order = await findMyOrderOr404(req, res);
  if (!order) return;

  const [restaurant, hasManager] = await Promise.all([
    Restaurant.findOne({ _id: order.restaurantId, isActive: true }),
    User.exists({
      role: "manager",
      isActive: true,
      restaurantId: order.restaurantId,
    }),
  ]);
  if (!restaurant || !hasManager) {
    return res
      .status(404)
      .json({ message: `${order.restaurantName} isn't taking orders anymore` });
  }

  const { lines, skipped, priceChanged } = await rebuildOrderLines(
    restaurant.id,
    order.items,
  );

  res.json({
    // Same shape as the app's cart restaurant
    restaurant: {
      _id: restaurant.id,
      name: restaurant.name,
      ...(restaurant.logo && { logo: restaurant.logo }),
      taxRate: restaurant.taxRate,
      deliveryFee: restaurant.deliveryFee,
      deliveryFeePerKm: restaurant.deliveryFeePerKm ?? 0,
      minOrder: restaurant.minOrder,
      services: restaurant.services,
      isOpenNow: isRestaurantOpen(restaurant),
    },
    lines,
    skipped,
    priceChanged,
  });
};
