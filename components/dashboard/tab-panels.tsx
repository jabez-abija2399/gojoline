"use client";

import dynamic from "next/dynamic";

/*
 * Each dashboard tab's client panels in their own chunks, loaded only with their tab. (Declared in a
 * client module: next/dynamic in the server page put every panel in one chunk on every tab.)
 */
export const MessagesPanel = dynamic(() => import("./messages-panel").then((m) => m.MessagesPanel));
export const BusinessPanel = dynamic(() => import("./business-panel").then((m) => m.BusinessPanel));
export const BookingsPanel = dynamic(() => import("./bookings-panel").then((m) => m.BookingsPanel));
export const BookingSetupPanel = dynamic(() => import("./booking-setup-panel").then((m) => m.BookingSetupPanel));
export const OrdersPanel = dynamic(() => import("./orders-panel").then((m) => m.OrdersPanel));
export const ReviewsPanel = dynamic(() => import("./reviews-panel").then((m) => m.ReviewsPanel));
export const AvailabilityPanel = dynamic(() => import("./availability-panel").then((m) => m.AvailabilityPanel));
export const SettingsPanel = dynamic(() => import("./settings-panel").then((m) => m.SettingsPanel));
export const GrowPanel = dynamic(() => import("./grow-panel").then((m) => m.GrowPanel));
