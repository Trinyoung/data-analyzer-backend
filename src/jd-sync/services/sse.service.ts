import { Injectable } from '@nestjs/common';
import { Subject, Observable } from 'rxjs';

export interface SyncNotification {
  type: 'error' | 'success' | 'info' | 'warning';
  message: string;
  data?: any;
  timestamp: Date;
}

/**
 * SSE服务
 * 用于向前端推送同步任务的通知消息
 */
@Injectable()
export class SseService {
  private notificationSubject = new Subject<SyncNotification>();

  /**
   * 获取通知流
   */
  getNotificationStream(): Observable<SyncNotification> {
    return this.notificationSubject.asObservable();
  }

  /**
   * 发送通知
   */
  sendNotification(notification: Omit<SyncNotification, 'timestamp'>) {
    this.notificationSubject.next({
      ...notification,
      timestamp: new Date(),
    });
  }

  /**
   * 发送错误通知
   */
  sendError(message: string, data?: any) {
    this.sendNotification({
      type: 'error',
      message,
      data,
    });
  }

  /**
   * 发送成功通知
   */
  sendSuccess(message: string, data?: any) {
    this.sendNotification({
      type: 'success',
      message,
      data,
    });
  }

  /**
   * 发送信息通知
   */
  sendInfo(message: string, data?: any) {
    this.sendNotification({
      type: 'info',
      message,
      data,
    });
  }

  /**
   * 发送警告通知
   */
  sendWarning(message: string, data?: any) {
    this.sendNotification({
      type: 'warning',
      message,
      data,
    });
  }
}
