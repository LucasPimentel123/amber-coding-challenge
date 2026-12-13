import { CheckCheck, CircleDot } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import type { OrderStatus } from "@/features/orders/orders.queries";

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  switch (status) {
    case "draft":
      return (
        <Badge variant="info">
          <CircleDot aria-hidden />
          Ready to execute
        </Badge>
      );
    case "issued":
      return (
        <Badge variant="success">
          <CheckCheck aria-hidden />
          Executed
        </Badge>
      );
    default: {
      const _exhaustive: never = status;
      return _exhaustive;
    }
  }
}
