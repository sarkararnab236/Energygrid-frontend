export type NotificationType = 'INFO' | 'WARNING' | 'ALERT' | 'SUCCESS';
export type NotificationCategory = 'OUTAGE' | 'TASK' | 'BILLING' | 'SCHEDULE' | 'WORK_ORDER' | 'SYSTEM' | string;
export type NotificationSeverity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type NotificationStatus = 'READ' | 'UNREAD';

export interface AppNotification {
  id: number;
  userId: number;
  entityId: number;
  /** New rich fields (backward-compatible — older rows leave these null). */
  title?: string;
  type?: NotificationType | string;
  relatedEntityType?: string;
  expiresAt?: string | null;
  /** Original fields. */
  message: string;
  category: NotificationCategory;
  severity: NotificationSeverity | string;
  status: NotificationStatus | string;
  createdAt: string;
}

export interface NotificationRequest {
  userId: number;
  entityId: number;
  message: string;
  category: string;
  severity: string;
  title?: string;
  type?: NotificationType;
  relatedEntityType?: string;
}
