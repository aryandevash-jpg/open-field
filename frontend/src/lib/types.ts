// Shapes returned by the OpenField API (only the fields the web app uses).

export type Role = "OWNER" | "ADMIN" | "COORDINATOR" | "MEMBER";
export type ReportStatus =
  | "SUBMITTED"
  | "UNDER_REVIEW"
  | "VERIFIED"
  | "RESOLUTION_PENDING"
  | "RESOLVED"
  | "REOPENED"
  | "REJECTED"
  | "DUPLICATE";
export type AssignmentStatus = "CLAIMED" | "IN_PROGRESS" | "COMPLETED" | "EXPIRED" | "CANCELLED" | "TRANSFERRED";

export type LatLng = { lat: number; lng: number };

export type Me = {
  id: string;
  name: string;
  email: string;
  isPlatformAdmin: boolean;
  emailVerifiedAt: string | null;
  emailNotifications: boolean;
  createdAt: string;
};

export type Invitation = { id: string; email: string; role: Role; expiresAt: string; createdAt: string; invitedBy: { id: string; name: string } };

export type InvitationPreview = {
  organization: { id: string; name: string };
  role: Role;
  email: string;
  invitedBy: string;
  expiresAt: string;
  accountExists: boolean;
};

export type Session = { id: string; userAgent: string | null; signedInAt: string; lastActiveAt: string; expiresAt: string; current: boolean };

export type Category = { id: string; name: string; slug: string; parentId: string | null; isActive: boolean; description: string | null };

// Duplicate suggestion: a summary of an open report near a point.
export type NearbyReport = {
  id: string;
  title: string;
  status: ReportStatus;
  createdAt: string;
  distanceMeters: number;
  location: LatLng;
};

export type Report = {
  id: string;
  title: string;
  description: string;
  categoryId: string;
  eventId: string | null;
  submittedByUserId: string | null;
  guestName?: string | null;
  status: ReportStatus;
  version: number;
  isSubscribed?: boolean;
  duplicateOfReportId: string | null;
  createdAt: string;
  location: LatLng;
  media?: { id: string; url: string; contentType: string | null; uploaded: boolean }[];
};

export type HistoryEntry = {
  id: string;
  action: string;
  fromStatus: ReportStatus | null;
  toStatus: ReportStatus | null;
  reason: string | null;
  details?: Record<string, { from: unknown; to: unknown }> | null;
  createdAt: string;
  actor: { id: string; name: string } | null;
};

export type Comment = { id: string; body: string; createdAt: string; author: { id: string; name: string } };

export type Collaboration = {
  id: string;
  status: "INVITED" | "ACCEPTED" | "DECLINED" | "REVOKED";
  organizationId: string;
  organization: { id: string; name: string };
  teams: { team: { id: string; name: string } }[];
  assignment?: {
    id: string;
    status: AssignmentStatus;
    organizationId: string;
    report: { id: string; title: string; status: ReportStatus };
    organization: { id: string; name: string };
  };
};

export type Assignment = {
  id: string;
  reportId: string;
  organizationId: string;
  teamId: string;
  status: AssignmentStatus;
  startDeadlineAt: string;
  startedAt: string | null;
  completedAt: string | null;
  endedAt: string | null;
  completionNote: string | null;
  supersedesAssignmentId: string | null;
  createdAt: string;
  team?: { id: string; name: string };
  organization?: { id: string; name: string };
  report?: { id: string; title: string; status: ReportStatus };
  collaborations?: Collaboration[];
};

export type MyOrganization = { id: string; role: Role; organization: { id: string; name: string; description: string | null } };

export type OrganizationDetail = {
  id: string;
  name: string;
  description: string | null;
  myRole: Role;
  myMembershipId: string;
  memberships: { id: string; role: Role; user: { id: string; name: string; email: string } }[];
  teams: {
    id: string;
    name: string;
    maxActiveAssignments?: number | null;
    memberships: { id: string; organizationMembership: { id: string; user: { id: string; name: string } } }[];
  }[];
};

export type Capability = { categoryId: string; category: { id: string; name: string; slug: string; parentId: string | null } };

export type ServiceArea = { id: string; name: string; createdAt: string; area: { type: "MultiPolygon"; coordinates: number[][][][] } };

export type Event = {
  id: string;
  title: string;
  description: string | null;
  startsAt: string;
  endsAt: string | null;
  status: "DRAFT" | "ACTIVE" | "COMPLETED" | "CANCELLED";
  hostOrganizationId: string;
  hostOrganization?: { id: string; name: string };
  location: LatLng | null;
  locationName: string | null;
};

export type Participation = {
  eventId: string;
  organizationId: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "REMOVED" | "WITHDRAWN";
  organization?: { id: string; name: string };
};

export type Notification = {
  id: string;
  type: string;
  title: string;
  reportId: string | null;
  eventId: string | null;
  readAt: string | null;
  createdAt: string;
};

export const MANAGER_ROLES: Role[] = ["OWNER", "ADMIN"];
export const COORDINATOR_ROLES: Role[] = ["OWNER", "ADMIN", "COORDINATOR"];

// Home feed (GET /feed): activity around a point, as summaries.
export type FeedItem = {
  id: string;
  title: string;
  status: ReportStatus;
  categoryName: string;
  createdAt: string;
  updatedAt: string;
  distanceMeters: number;
  location: LatLng;
  lastAction: string | null;
  lastActionAt: string | null;
  workingOrganization: string | null;
  isMine: boolean;
  canView: boolean;
};

export type Feed = {
  radiusMeters: number;
  days: number;
  stats: { reported: number; inProgress: number; resolved: number };
  items: FeedItem[];
  organizations: { id: string; name: string }[];
  events: {
    id: string;
    title: string;
    startsAt: string;
    endsAt: string | null;
    locationName: string | null;
    distanceMeters: number;
    location: LatLng;
    hostOrganization: { name: string };
  }[];
};
