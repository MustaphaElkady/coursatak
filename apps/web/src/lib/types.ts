import type {
  AssistantPermission,
  CursorPaginationMeta,
  DeviceSecurityMode,
  PagePaginationMeta,
  RoleName,
  UserStatus,
} from '@coursatak/shared-types';

export interface SessionUser {
  id: string;
  fullName: string;
  phone: string;
  email: string | null;
  status: UserStatus;
  roles: RoleName[];
  instructorProfile?: {
    id: string;
    displayNameAr: string;
    displayNameEn: string | null;
    bioAr: string | null;
    bioEn: string | null;
    specializationAr: string;
    specializationEn: string | null;
    status: string;
  } | null;
  assistantDelegations?: Array<{
    id: string;
    instructorId: string;
    permissions: AssistantPermission[];
    instructor: { id: string; displayNameAr: string; displayNameEn: string | null };
  }>;
}

export interface AdminOverviewData {
  kpis: {
    totalStudents: number;
    pendingStudents: number;
    activeEnrollments: number;
    activeInstructors: number;
    totalCourses: number;
    totalVideoAssets: number;
    readyVideoAssets: number;
    openSecurityAlerts: number;
  };
  enrollmentTrends: Array<{ date: string; total: number; active: number }>;
  recentRegistrations: Array<{
    id: string;
    fullName: string;
    phone: string;
    status: string;
    createdAt: string;
    studentProfile: { studentCode: string; university: string } | null;
  }>;
  recentSecurityIncidents: Array<{
    id: string;
    eventType: string;
    riskScore: number;
    status: string;
    deviceModel: string | null;
    ipAddress: string;
    createdAt: string;
    student: {
      id: string;
      fullName: string;
      phone: string;
      studentProfile: { studentCode: string } | null;
    };
  }>;
}

export interface InstructorOverviewData {
  coursesCount: number;
  publishedCoursesCount: number;
  activeEnrollmentsCount: number;
  videoAssetsCount: number;
  totalLessonsCount: number;
  completedLessonsCount: number;
  courseEngagement: Array<{
    courseId: string;
    titleAr: string;
    titleEn: string | null;
    status: string;
    sectionsCount: number;
    activeEnrollmentsCount: number;
    materialsCount: number;
  }>;
}

export interface StudentListItem {
  id: string;
  fullName: string;
  phone: string;
  email: string | null;
  status: UserStatus;
  statusReason: string | null;
  approvedAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  studentProfile: {
    studentCode: string;
    university: string;
    faculty: string | null;
    academicYear: string;
  } | null;
  deviceBindings: Array<{
    id: string;
    platform: string;
    deviceModel: string;
    osVersion: string;
    attestationStatus: string;
    status: string;
    lastSeenAt: string;
  }>;
  _count: {
    enrollments: number;
    securityAlerts: number;
  };
}

export interface SecurityAlertItem {
  id: string;
  studentId: string;
  existingBindingId: string | null;
  attemptedAppInstanceId: string | null;
  attemptedDeviceFingerprint: string;
  platform: string | null;
  deviceManufacturer: string | null;
  deviceModel: string | null;
  osVersion: string | null;
  ipAddress: string;
  countryCode: string | null;
  attestationStatus: string;
  eventType: string;
  riskScore: number;
  riskSignals: Record<string, unknown>;
  status: string;
  resolutionNote: string | null;
  createdAt: string;
  resolvedAt: string | null;
  student: {
    id: string;
    fullName: string;
    phone: string;
    email?: string | null;
    status: string;
    lastLoginAt?: string | null;
    studentProfile: { studentCode: string; university?: string } | null;
  };
  existingBinding: {
    id: string;
    platform: string;
    deviceManufacturer: string | null;
    deviceModel: string;
    osVersion: string;
    appInstanceId: string;
    attestationStatus: string;
    status: string;
    firstBoundAt: string;
    lastSeenAt: string;
  } | null;
  previousIncidentsCount?: number;
  previousIncidents?: Array<{
    id: string;
    eventType: string;
    riskScore: number;
    status: string;
    deviceModel: string | null;
    ipAddress: string;
    createdAt: string;
  }>;
  adminActions?: Array<{
    id: string;
    action: string;
    reason: string;
    createdAt: string;
    admin: { id: string; fullName: string };
  }>;
}

export interface SecurityPolicyData {
  id: string;
  name: string;
  deviceSecurityMode: DeviceSecurityMode;
  strictAutoBan: boolean;
  deviceLimit: number;
  defaultOfflineLicenseDays: number;
  onlineAuthTtlSeconds: number;
  requirePlatformAttestation: boolean;
  blockPlaybackOnOpenAlert: boolean;
  maskWatermarkPhone: boolean;
  updatedAt: string;
}

export interface SubjectItem {
  id: string;
  nameAr: string;
  nameEn: string | null;
  slug: string;
  descriptionAr: string | null;
  descriptionEn: string | null;
  isActive: boolean;
  sortOrder: number;
  _count?: { courses: number };
}

export interface InstructorItem {
  id: string;
  userId: string;
  displayNameAr: string;
  displayNameEn: string | null;
  bioAr: string | null;
  bioEn: string | null;
  specializationAr: string;
  specializationEn: string | null;
  status: string;
  createdAt: string;
  user: { id: string; fullName: string; phone: string; email: string | null; status: string };
  _count?: { courses: number };
}

export interface CourseItem {
  id: string;
  instructorId: string;
  subjectId: string;
  titleAr: string;
  titleEn: string | null;
  slug: string;
  descriptionAr: string | null;
  descriptionEn: string | null;
  academicLevel: string | null;
  priceAmount: string;
  currency: string;
  offlineLicenseDaysOverride: number | null;
  status: string;
  publishedAt: string | null;
  createdAt: string;
  subject: SubjectItem;
  thumbnail: { id: string; storageKey: string; mimeType: string } | null;
  instructor: { id: string; displayNameAr: string; displayNameEn: string | null };
  _count?: { sections: number; enrollments: number };
  sections?: Array<{
    id: string;
    titleAr: string;
    titleEn: string | null;
    position: number;
    lessons: Array<{
      id: string;
      titleAr: string;
      titleEn: string | null;
      descriptionAr: string | null;
      durationSeconds: number;
      position: number;
      isPublished: boolean;
      allowOfflineDownload: boolean;
      videoAssetId: string | null;
    }>;
  }>;
}

export interface VideoAssetItem {
  id: string;
  instructorId: string;
  provider: string;
  providerAssetId: string;
  title: string;
  durationSeconds: number | null;
  status: string;
  createdAt: string;
}

export interface EnrollmentItem {
  id: string;
  studentId: string;
  courseId: string;
  status: string;
  activatedAt: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
  revokeReason: string | null;
  createdAt: string;
  student: {
    id: string;
    fullName: string;
    phone: string;
    status: string;
    studentProfile: { studentCode: string; university: string } | null;
  };
  course: {
    id: string;
    titleAr: string;
    titleEn: string | null;
    instructorId: string;
    instructor?: { displayNameAr: string };
  };
}

export interface PaymentRecordItem {
  id: string;
  studentId: string;
  courseId: string | null;
  enrollmentId: string | null;
  amount: string;
  currency: string;
  paymentMethod: string;
  reference: string;
  receiptStorageKey: string | null;
  verificationStatus: string;
  verifiedAt: string | null;
  verificationNote: string | null;
  createdAt: string;
  student: {
    id: string;
    fullName: string;
    phone: string;
    studentProfile: { studentCode: string } | null;
  };
  course: { id: string; titleAr: string; titleEn: string | null } | null;
  verifiedBy: { id: string; fullName: string } | null;
}

export interface PaginatedResponse<T> {
  data: T[];
  meta: {
    pagination?: PagePaginationMeta | CursorPaginationMeta;
    openCount?: number;
    unreadCount?: number;
    requestId: string;
    timestamp: string;
  };
}
