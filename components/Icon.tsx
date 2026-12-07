import { createElement } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowUpRight,
  Bed,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  CloudRain,
  Copy,
  Download,
  Ellipsis,
  ExternalLink,
  GripVertical,
  History,
  LayoutGrid,
  Lightbulb,
  Lock,
  LockOpen,
  MapPin,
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
  Sparkles,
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
  | "arrowDown"
  | "arrowLeft"
  | "arrowUp"
  | "arrowUpRight"
  | "bed"
  | "calendar"
  | "check"
  | "chevronDown"
  | "chevronUp"
  | "clipboardCheck"
  | "clock"
  | "close"
  | "cloudRain"
  | "copy"
  | "download"
  | "edit"
  | "externalLink"
  | "grip"
  | "history"
  | "layoutGrid"
  | "lightbulb"
  | "lock"
  | "mapPin"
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
  | "sparkles"
  | "stop"
  | "sun"
  | "train"
  | "trash"
  | "undo"
  | "unlock"
  | "upload"
  | "utensils";

const ICONS: Record<IconName, LucideIcon> = {
  arrowDown: ArrowDown,
  arrowLeft: ArrowLeft,
  arrowUp: ArrowUp,
  arrowUpRight: ArrowUpRight,
  bed: Bed,
  calendar: Calendar,
  check: Check,
  chevronDown: ChevronDown,
  chevronUp: ChevronUp,
  clipboardCheck: ClipboardCheck,
  clock: Clock,
  close: X,
  cloudRain: CloudRain,
  copy: Copy,
  download: Download,
  edit: PenLine,
  externalLink: ExternalLink,
  grip: GripVertical,
  history: History,
  layoutGrid: LayoutGrid,
  lightbulb: Lightbulb,
  lock: Lock,
  mapPin: MapPin,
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
  sparkles: Sparkles,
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
    strokeWidth: 2,
    "aria-hidden": true,
    className,
    ...(name === "stop" ? { fill: "currentColor", stroke: "none" } : {}),
  });
}
