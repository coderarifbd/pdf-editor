import type { Metadata } from "next";
import { OrderErrorBoundary } from "@/components/order/OrderErrorBoundary";
import { OrderWorkbench } from "@/components/order/OrderWorkbench";

export const metadata: Metadata = {
  title: "Final Default Judgment Generator",
};

export default function OrderPage() {
  return (
    <OrderErrorBoundary>
      <OrderWorkbench />
    </OrderErrorBoundary>
  );
}
