import React from 'react';
import { Icon, addCollection } from '@iconify/react';
import { vadivamIconCollection } from '@/lib/vadivamIconData';

addCollection(vadivamIconCollection);

export interface VadivamIconProps extends React.SVGAttributes<SVGSVGElement> {
  size?: number | string;
  strokeWidth?: number | string;
}

function createVadivamIcon(name: string) {
  const Component: React.FC<VadivamIconProps> = ({
    size,
    strokeWidth: _strokeWidth,
    className,
    style,
    ...rest
  }) => {
    const dimension = size !== undefined ? size : undefined;
    return (
      <Icon
        icon={`vadivam:${name}`}
        width={dimension}
        height={dimension}
        className={className}
        style={style}
        {...(rest as any)}
      />
    );
  };
  Component.displayName = `Vadivam(${name})`;
  return Component;
}

export type LucideIcon = React.FC<VadivamIconProps>;

export const AlertCircle = createVadivamIcon('circle-alert');
export const AlertTriangle = createVadivamIcon('triangle-exclamation-point');
export const AlignCenter = createVadivamIcon('text-align-center');
export const AlignJustify = createVadivamIcon('text-align-justify');
export const AlignLeft = createVadivamIcon('text-align-start');
export const AlignRight = createVadivamIcon('text-align-end');
export const ArrowDown = createVadivamIcon('arrow-down');
export const ArrowLeft = createVadivamIcon('arrow-left');
export const ArrowRight = createVadivamIcon('arrow-right');
export const ArrowUp = createVadivamIcon('arrow-up');
export const Award = createVadivamIcon('award');
export const BarChart3 = createVadivamIcon('chart-column');
export const Bell = createVadivamIcon('bell');
export const BellRing = createVadivamIcon('bell-ring');
export const Bold = createVadivamIcon('bold');
export const BookCheck = createVadivamIcon('book-check');
export const BookOpen = createVadivamIcon('book-open');
export const Building = createVadivamIcon('building');
export const Calculator = createVadivamIcon('calculator');
export const Calendar = createVadivamIcon('calendar');
export const CalendarCheck = createVadivamIcon('calendar-check');
export const CalendarClock = createVadivamIcon('calendar-clock');
export const CalendarDays = createVadivamIcon('calendar-days');
export const Camera = createVadivamIcon('camera');
export const Check = createVadivamIcon('check');
export const CheckCircle = createVadivamIcon('circle-check');
export const CheckCircle2 = createVadivamIcon('circle-check-big');
export const CheckSquare = createVadivamIcon('square-check');
export const ChevronLeft = createVadivamIcon('chevron-left');
export const ChevronRight = createVadivamIcon('chevron-right');
export const ClipboardList = createVadivamIcon('clipboard-list');
export const Clock = createVadivamIcon('clock');
export const Coins = createVadivamIcon('coins');
export const Compass = createVadivamIcon('compass');
export const Copy = createVadivamIcon('copy');
export const CreditCard = createVadivamIcon('credit-card');
export const Download = createVadivamIcon('download');
export const Edit = createVadivamIcon('square-pen');
export const Edit3 = createVadivamIcon('square-pen');
export const ExternalLink = createVadivamIcon('external-link');
export const Eye = createVadivamIcon('eye');
export const EyeOff = createVadivamIcon('eye-off');
export const FileBarChart = createVadivamIcon('file-chart-column');
export const FileCheck2 = createVadivamIcon('file-check-corner');
export const FileDown = createVadivamIcon('file-down');
export const FileEdit = createVadivamIcon('file-pen-line');
export const FileSignature = createVadivamIcon('signature');
export const FileText = createVadivamIcon('file-text');
export const Filter = createVadivamIcon('funnel');
export const FlaskConical = createVadivamIcon('flask-conical');
export const FolderPlus = createVadivamIcon('folder-plus');
export const GraduationCap = createVadivamIcon('graduation-cap');
export const Heading1 = createVadivamIcon('heading-1');
export const Heading2 = createVadivamIcon('heading-2');
export const HelpCircle = createVadivamIcon('circle-question-mark');
export const History = createVadivamIcon('rotate-ccw');
export const IdCard = createVadivamIcon('id-card');
export const Image = createVadivamIcon('image');
export const ImagePlus = createVadivamIcon('image-plus');
export const Info = createVadivamIcon('info');
export const Italic = createVadivamIcon('italic');
export const KeyRound = createVadivamIcon('key-round');
export const Languages = createVadivamIcon('languages');
export const LayoutDashboard = createVadivamIcon('layout-dashboard');
export const Link2 = createVadivamIcon('link-2');
export const List = createVadivamIcon('list');
export const ListChecks = createVadivamIcon('list-checks');
export const ListOrdered = createVadivamIcon('list-ordered');
export const Loader2 = createVadivamIcon('loader-circle');
export const Lock = createVadivamIcon('lock');
export const LogOut = createVadivamIcon('log-out');
export const Mail = createVadivamIcon('mail');
export const MapPin = createVadivamIcon('map-pin');
export const Megaphone = createVadivamIcon('megaphone');
export const Menu = createVadivamIcon('menu');
export const MessageCircle = createVadivamIcon('message-circle');
export const MessageSquareText = createVadivamIcon('message-square-text');
export const Move = createVadivamIcon('move');
export const Pause = createVadivamIcon('pause');
export const PauseCircle = createVadivamIcon('circle-pause');
export const Pencil = createVadivamIcon('pencil');
export const Phone = createVadivamIcon('phone');
export const Play = createVadivamIcon('play');
export const PlayCircle = createVadivamIcon('circle-play');
export const Plus = createVadivamIcon('plus');
export const Power = createVadivamIcon('power');
export const Printer = createVadivamIcon('printer');
export const QrCode = createVadivamIcon('qr-code');
export const Receipt = createVadivamIcon('receipt');
export const Redo2 = createVadivamIcon('redo-2');
export const RefreshCw = createVadivamIcon('refresh-cw');
export const RemoveFormatting = createVadivamIcon('remove-formatting');
export const Repeat = createVadivamIcon('repeat');
export const Reply = createVadivamIcon('reply');
export const RotateCcw = createVadivamIcon('rotate-ccw');
export const Save = createVadivamIcon('save');
export const ScanFace = createVadivamIcon('scan-face');
export const ScanLine = createVadivamIcon('scan-line');
export const School = createVadivamIcon('school');
export const Search = createVadivamIcon('search');
export const Send = createVadivamIcon('send');
export const Settings = createVadivamIcon('settings');
export const Shield = createVadivamIcon('shield');
export const ShieldAlert = createVadivamIcon('shield-alert');
export const ShieldCheck = createVadivamIcon('shield-check');
export const ShieldX = createVadivamIcon('shield-x');
export const Shuffle = createVadivamIcon('shuffle');
export const Sliders = createVadivamIcon('sliders-horizontal');
export const Smartphone = createVadivamIcon('smartphone');
export const Sparkles = createVadivamIcon('sparkles');
export const SwitchCamera = createVadivamIcon('switch-camera');
export const Table = createVadivamIcon('table');
export const Tag = createVadivamIcon('tag');
export const Target = createVadivamIcon('target');
export const Trash = createVadivamIcon('trash');
export const Trash2 = createVadivamIcon('trash-2');
export const TrendingDown = createVadivamIcon('trending-down');
export const TrendingUp = createVadivamIcon('trending-up');
export const TriangleAlert = createVadivamIcon('triangle-alert');
export const Underline = createVadivamIcon('underline');
export const Undo2 = createVadivamIcon('undo-2');
export const Upload = createVadivamIcon('upload');
export const UploadCloud = createVadivamIcon('cloud-upload');
export const User = createVadivamIcon('user');
export const UserCheck = createVadivamIcon('user-check');
export const UserCircle = createVadivamIcon('circle-user');
export const UserPlus = createVadivamIcon('user-plus');
export const UserX = createVadivamIcon('user-x');
export const Users = createVadivamIcon('users');
export const VideoOff = createVadivamIcon('video-off');
export const Volume2 = createVadivamIcon('volume-2');
export const X = createVadivamIcon('x');
export const XCircle = createVadivamIcon('circle-x');
export const ZoomIn = createVadivamIcon('zoom-in');
export const ZoomOut = createVadivamIcon('zoom-out');
