import {
  MonitorIcon,
  SmartphoneIcon,
  TabletIcon,
  type LucideIcon,
} from "lucide-react"

import type { DeviceKind } from "@/service"

export const DEVICE_LOOKS: Record<
  DeviceKind,
  { label: string; icon: LucideIcon }
> = {
  phone: { label: "Phone", icon: SmartphoneIcon },
  tablet: { label: "Tablet", icon: TabletIcon },
  desktop: { label: "Computer", icon: MonitorIcon },
}
