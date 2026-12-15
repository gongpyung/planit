import { createElement } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowUpRight,
  Bed,
  Calendar,
  Car,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  CloudRain,
  Compass,
  Copy,
  Download,
  Ellipsis,
  ExternalLink,
  Footprints,
  GripVertical,
  History,
  LayoutGrid,
  Lightbulb,
  LocateFixed,
  Lock,
  LockOpen,
  Map as MapIcon,
  MapPin,
  Maximize2,
  MessageSquare,
  Monitor,
  Moon,
  PanelRightClose,
  PenLine,
  Plane,
  Plus,
  Route,
  Search,
  Send,
  Share2,
  Square,
  Sun,
  TrainFront,
  Trash2,
  Undo2,
  Upload,
  Utensils,
  X,
  type LucideIcon,
} from "lucide-react";

export type IconName =
  | "alertTriangle"
  | "arrowDown"
  | "arrowLeft"
  | "arrowUp"
  | "arrowUpRight"
  | "bed"
  | "calendar"
  | "car"
  | "check"
  | "chevronDown"
  | "chevronUp"
  | "clipboardCheck"
  | "clock"
  | "close"
  | "cloudRain"
  | "compass"
  | "copy"
  | "download"
  | "edit"
  | "externalLink"
  | "footprints"
  | "grip"
  | "history"
  | "layoutGrid"
  | "lightbulb"
  | "locateFixed"
  | "lock"
  | "map"
  | "mapPin"
  | "maximize"
  | "messageSquare"
  | "monitor"
  | "moon"
  | "moreHorizontal"
  | "panelRightClose"
  | "plane"
  | "plus"
  | "route"
  | "search"
  | "send"
  | "share"
  | "stop"
  | "sun"
  | "train"
  | "trash"
  | "undo"
  | "unlock"
  | "upload"
  | "utensils";

const ICONS: Record<IconName, LucideIcon> = {
  alertTriangle: AlertTriangle,
  arrowDown: ArrowDown,
  arrowLeft: ArrowLeft,
  arrowUp: ArrowUp,
  arrowUpRight: ArrowUpRight,
  bed: Bed,
  calendar: Calendar,
  car: Car,
  check: Check,
  chevronDown: ChevronDown,
  chevronUp: ChevronUp,
  clipboardCheck: ClipboardCheck,
  clock: Clock,
  close: X,
  cloudRain: CloudRain,
  compass: Compass,
  copy: Copy,
  download: Download,
  edit: PenLine,
  externalLink: ExternalLink,
  footprints: Footprints,
  grip: GripVertical,
  history: History,
  layoutGrid: LayoutGrid,
  lightbulb: Lightbulb,
  locateFixed: LocateFixed,
  lock: Lock,
  map: MapIcon,
  mapPin: MapPin,
  maximize: Maximize2,
  messageSquare: MessageSquare,
  monitor: Monitor,
  moon: Moon,
  moreHorizontal: Ellipsis,
  panelRightClose: PanelRightClose,
  plane: Plane,
  plus: Plus,
  route: Route,
  search: Search,
  send: Send,
  share: Share2,
  stop: Square,
  sun: Sun,
  train: TrainFront,
  trash: Trash2,
  undo: Undo2,
  unlock: LockOpen,
  upload: Upload,
  utensils: Utensils,
};

export const ICON_NAMES = Object.keys(ICONS) as IconName[];

/** Renders a lucide-react icon behind the existing IconName adapter API. */
export function Icon({
  name,
  size = 16,
  className,
}: {
  name: IconName;
  size?: number;
  className?: string;
}) {
  return createElement(ICONS[name], {
    size,
    strokeWidth: 1.75,
    "aria-hidden": true,
    className,
    ...(name === "stop" ? { fill: "currentColor", stroke: "none" } : {}),
  });
}
