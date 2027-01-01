export type ProviderId = "groq" | "openai" | "openrouter" | "custom";

export type Settings = {
  provider: ProviderId;
  baseUrl: string;
  apiKey: string;
  model: string;
  visionModel: string;
};

export type PageInfo = {
  url: string;
  title: string;
};

export type Result<T> = { ok: true; data: T } | { ok: false; error: string };

export type WaitNotice = (milliseconds: number) => () => void;

export type ScrollDirection = "up" | "down";

export type KeyName = "Enter" | "Escape" | "Tab";

export type PageAction =
  | { kind: "click"; index: number }
  | { kind: "type"; index: number; text: string }
  | { kind: "select"; index: number; option: string }
  | { kind: "pick_date"; index: number; date: string }
  | { kind: "upload"; index: number; files: string[] }
  | { kind: "press"; key: KeyName }
  | { kind: "scroll"; direction: ScrollDirection }
  | { kind: "goto"; url: string }
  | { kind: "click_at"; x: number; y: number };

export type RiskLevel = "safe" | "reversible" | "consequential";

export type PlannedAction = PageAction & {
  risk?: RiskLevel;
  blank?: string;
  value?: string;
  optional?: boolean;
};

export type Check =
  { kind: "text_present"; text: string } | { kind: "url_matches"; pattern: string };

export type CheckResult = {
  passed: boolean;
  detail: string;
};

export type PlanStatus = "continue" | "done" | "stuck" | "ask" | "handoff";

export type HandoffKind = "captcha" | "sign_in" | "code" | "fill";

export type Plan = {
  thought: string;
  status: PlanStatus;
  actions: PlannedAction[];
  check?: Check;
  summary?: string;
  question?: string;
  blank?: string;
  options?: number[];
  handoff?: HandoffKind;
};

export type Usage = {
  promptTokens: number;
  completionTokens: number;
};

export type TaskStats = {
  aiCalls: number;
  promptTokens: number;
  completionTokens: number;
  actions: number;
  brokenSteps: number;
  repairedSteps: number;
  screenshots: number;
  questionsAsked: number;
  skippedSteps: number;
  closedPopups: number;
  handoffs: number;
  failedActions: number;
};

export type TaskOutcome = "success" | "stuck" | "failed" | "stopped" | "declined";

export type TaskResult = {
  outcome: TaskOutcome;
  summary: string;
  stats: TaskStats;
  replayed: boolean;
  routeSaved: boolean;
};

export type RouteStep = {
  action: PageAction;
  fingerprint?: Fingerprint;
  risk: RiskLevel;
  optional?: boolean;
  secret?: SecretKind;
};

export type RouteStats = {
  runs: number;
  successes: number;
  failStreak: number;
  lastSuccess?: number;
};

export type Route = {
  id: string;
  domain: string;
  description: string;
  blanks: string[];
  startUrl?: string;
  steps: RouteStep[];
  done: Check;
  stats: RouteStats;
  stale: boolean;
  createdAt: number;
  version: 1;
};

export type RouteMatch = {
  routeId: string;
  values: Record<string, string>;
};

export type ChosenRoute = {
  route: Route;
  values: Record<string, string>;
};

export type RunLog = {
  id: string;
  domain: string;
  routeId?: string;
  startedAt: number;
  milliseconds: number;
  outcome: TaskOutcome;
  replayed: boolean;
  aiCalls: number;
  promptTokens: number;
  completionTokens: number;
  actions: number;
  brokenSteps: number;
  repairedSteps: number;
  screenshots: number;
  questionsAsked: number;
  skippedSteps: number;
  closedPopups: number;
  handoffs: number;
  failedActions?: number;
  driver?: "claude";
};

export type ClaudeTool =
  "start_task" | "replay_route" | "read_page" | "look" | "act" | "finish_task";

export type ClaudeImage = {
  mimeType: string;
  base64: string;
};

export type ClaudeCall = {
  type: "call";
  id: string;
  tool: ClaudeTool;
  args: Record<string, unknown>;
};

export type ClaudeReply = {
  text: string;
  isError?: boolean;
  image?: ClaudeImage;
};

export type ClaudeLinkStatus = "off" | "waiting" | "connected";

export type TargetResult = {
  index: number;
  label: string;
};

export type Choice = {
  index: number;
  name: string;
};

export type QuestionOption = {
  index: number;
  label: string;
};

export type DetailKind = "text" | "email" | "tel" | "date";

export type DetailRequest = {
  name: string;
  label: string;
  kind: DetailKind;
};

export type GivenDetail = DetailRequest & {
  value?: string;
};

export type Question = {
  text: string;
  detail: string;
  options: QuestionOption[];
  continueLabel?: string;
  details?: DetailRequest[];
  canSelfFill?: boolean;
};

export type Answer =
  | { kind: "option"; option: QuestionOption }
  | { kind: "text"; text: string }
  | { kind: "details"; values: Record<string, string>; selfFill: string[] }
  | { kind: "stop" }
  | { kind: "continue" }
  | { kind: "cancelled" };

export type SecretKind = "password" | "code";

export type DomainSecret = {
  username?: string;
  password: string;
};

export type SavedLogin = {
  domain: string;
  username?: string;
};

export type Snapshot = PageInfo & {
  headings: string[];
  messages?: string[];
  lists?: string[];
  elements: string[];
  omitted: number;
};

export type Screenshot = {
  dataUrl: string;
  width: number;
  height: number;
};

export type Viewport = {
  width: number;
  height: number;
};

export type SnapshotRequest = {
  type: "snapshot";
};

export type LocateRequest = {
  type: "locate";
  index: number;
};

export type SelectRequest = {
  type: "select";
  index: number;
  option: string;
};

export type ScrollRequest = {
  type: "scroll";
  direction: ScrollDirection;
};

export type SettleRequest = {
  type: "settle";
};

export type SyntheticRequest = {
  type: "synthetic";
  action: PageAction;
};

export type CheckRequest = {
  type: "check";
  check: Check;
};

export type DescribeRequest = {
  type: "describe";
  index: number;
};

export type TargetRequest = {
  type: "target";
  fingerprint: Fingerprint;
  waitMilliseconds?: number;
};

export type CloseControlRequest = {
  type: "close-control";
  index: number;
};

export type ViewportRequest = {
  type: "viewport";
};

export type PointRequest = Point & {
  type: "point";
};

export type ChoicesRequest = {
  type: "choices";
  fingerprint: Fingerprint;
};

export type TypedRequest = {
  type: "typed";
  index: number;
  text: string;
};

export type FindOptionRequest = {
  type: "find-option";
  index: number;
  option: string;
  waitMilliseconds: number;
};

export type SelectResult = Result<{ label: string }> | { ok: false; error: string; custom: true };

export type OptionResult =
  | { ok: true; data: { index: number; text: string; list: string } }
  | { ok: false; error: string; searchable: boolean };

export type CalendarStepRequest = {
  type: "calendar-step";
  index: number;
  date: string;
  useArrows: boolean;
};

export type WatchRequest = {
  type: "watch";
  index: number;
};

export type WatchedRequest = {
  type: "watched";
};

export type DateShownRequest = {
  type: "date-shown";
  index: number;
  date: string;
};

export type CalendarStep =
  | { kind: "done" }
  | { kind: "open" }
  | { kind: "day"; index: number }
  | { kind: "changed"; shown: number }
  | { kind: "select"; index: number; option: string; shown: number }
  | { kind: "arrow"; index: number; shown: number }
  | { kind: "error"; error: string };

export type SelectTextRequest = {
  type: "select-text";
  index: number;
};

export type PhoneTextRequest = {
  type: "phone-text";
  index: number;
  text: string;
};

export type TotalRequest = {
  type: "total";
};

export type FieldPhase = "remember" | "compare";

export type FieldsRequest = {
  type: "fields";
  phase: FieldPhase;
};

export type TypedState = "matches" | "moved" | "differs" | "empty";

export type OverlayState = "working" | "waiting" | "hidden" | "capture" | "restore";

export type OverlayRequest = {
  type: "overlay";
  state: OverlayState;
};

export type CursorRequest = {
  type: "cursor";
  x: number;
  y: number;
};

export type FileTargetRequest = {
  type: "file-target";
  index: number;
};

export type FileTarget = { token: string; multiple: boolean } | null;

export type FilesSetRequest = {
  type: "files-set";
  token: string;
};

export type FilesSet = { names: string[]; empty: string[] } | null;

export type ContentRequest =
  | SnapshotRequest
  | LocateRequest
  | SelectRequest
  | ScrollRequest
  | SettleRequest
  | SyntheticRequest
  | CheckRequest
  | DescribeRequest
  | TargetRequest
  | ViewportRequest
  | PointRequest
  | ChoicesRequest
  | CloseControlRequest
  | TypedRequest
  | FindOptionRequest
  | CalendarStepRequest
  | DateShownRequest
  | SelectTextRequest
  | PhoneTextRequest
  | TotalRequest
  | FieldsRequest
  | OverlayRequest
  | CursorRequest
  | WatchRequest
  | WatchedRequest
  | FileTargetRequest
  | FilesSetRequest;

export type TabTarget = {
  tabId?: number;
};

export type RunActionsRequest = TabTarget & {
  type: "run-actions";
  actions: PageAction[];
  keepAttached?: boolean;
  acceptDialogs?: boolean;
};

export type ReleaseRequest = TabTarget & {
  type: "release";
};

export type ScreenshotRequest = TabTarget & {
  type: "screenshot";
};

export type PanelRequest =
  | (SnapshotRequest & TabTarget)
  | (CheckRequest & TabTarget)
  | (TargetRequest & TabTarget)
  | (PointRequest & TabTarget)
  | (ChoicesRequest & TabTarget)
  | (CloseControlRequest & TabTarget)
  | (FieldsRequest & TabTarget)
  | (TotalRequest & TabTarget)
  | (OverlayRequest & TabTarget)
  | RunActionsRequest
  | ReleaseRequest
  | ScreenshotRequest;

export type Point = {
  x: number;
  y: number;
};

export type LocatedElement = Point & {
  label: string;
};

export type LocateResult = Result<LocatedElement> | { ok: false; error: string; blocked: true };

export type DescribedElement = {
  fingerprint: Fingerprint;
  closeControl: boolean;
  secret?: SecretKind;
  readOnly?: boolean;
  phone?: boolean;
};

export type InputMethod = "debugger" | "synthetic" | "page";

export type ActionStepResult = {
  label: string;
  ok: boolean;
  via: InputMethod;
  error?: string;
  fingerprint?: Fingerprint;
  closeControl?: boolean;
  blocked?: boolean;
  handoff?: Exclude<HandoffKind, "captcha" | "fill">;
  secret?: SecretKind;
  dialog?: string;
};

export type ActionReport = {
  steps: ActionStepResult[];
  notice?: string;
};

export type ContentResponses = {
  snapshot: Snapshot;
  locate: LocateResult;
  select: SelectResult;
  "find-option": OptionResult;
  "calendar-step": CalendarStep;
  "date-shown": boolean;
  scroll: Result<{ label: string }>;
  settle: PageInfo;
  synthetic: Result<{ label: string }>;
  check: CheckResult;
  describe: Result<DescribedElement>;
  target: Result<TargetResult>;
  viewport: Viewport;
  point: Result<{ label: string }>;
  choices: Result<Choice[]>;
  "close-control": Result<TargetResult>;
  typed: TypedState;
  "select-text": boolean;
  "phone-text": string | null;
  total: string | null;
  fields: string[];
  overlay: null;
  cursor: null;
  watch: boolean;
  watched: boolean;
  "file-target": FileTarget;
  "files-set": FilesSet;
};

export type PanelResponses = {
  snapshot: Result<Snapshot>;
  check: Result<CheckResult>;
  target: Result<TargetResult>;
  "run-actions": Result<ActionReport>;
  release: Result<null>;
  overlay: Result<null>;
  screenshot: Result<Screenshot>;
  point: Result<{ label: string }>;
  choices: Result<Choice[]>;
  "close-control": Result<TargetResult>;
  fields: Result<string[]>;
  total: Result<string | null>;
};

export type FingerprintAttributes = {
  id?: string;
  name?: string;
  testid?: string;
  type?: string;
  placeholder?: string;
  hrefPath?: string;
};

export type Fingerprint = {
  role: string;
  name: string;
  tag: string;
  text?: string;
  attrs?: FingerprintAttributes;
  css?: string;
  near?: string;
  row?: string;
};

export type ActiveTab = {
  id: number;
  title: string;
  url: string;
  favIconUrl?: string;
};

export type StepStatus = "running" | "done" | "failed" | "stopped";

export type RunStep = {
  id: string;
  label: string;
  status: StepStatus;
};

export type RunStatus = "running" | "done" | "failed" | "stopped";

export type Run = {
  id: string;
  request: string;
  status: RunStatus;
  steps: RunStep[];
  startedAt: number;
  endedAt?: number;
  reply?: string;
  output?: string;
  error?: string;
  note?: string;
  stats?: TaskStats;
};
