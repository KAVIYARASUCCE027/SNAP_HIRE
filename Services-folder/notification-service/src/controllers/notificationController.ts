import { Request, Response } from 'express';
import Notification, { toApiShape } from '../models/Notification.js';

/**
 * The caller's notifications, newest first.
 * - `unread=true` lists only unread ones; totalElements then counts that same set.
 * - `before=<ISO date-time>` continues a list after its oldest loaded item. Unlike `page`, it stays
 *   correct while the reader marks items read (which shrinks the unread list) or new ones arrive,
 *   so the notifications page loads more with it; `page` is ignored when it is given.
 * - `hasMore` says whether older notifications follow this batch.
 */
export const getNotifications = async (req: Request, res: Response): Promise<void> => {
    try {
        const userId = req.user?.sub;
        if (!userId) {
            res.status(401).json({ message: 'Unauthorized' });
            return;
        }

        const page = Math.max(0, parseInt(req.query.page as string) || 0);
        const size = Math.min(100, Math.max(1, parseInt(req.query.size as string) || 20));

        const filter: Record<string, unknown> = { userId };
        if (req.query.unread === 'true') {
            filter.read = false;
        }

        let before: Date | null = null;
        if (typeof req.query.before === 'string' && req.query.before) {
            before = new Date(req.query.before);
            if (Number.isNaN(before.getTime())) {
                res.status(400).json({ message: 'before must be an ISO date-time' });
                return;
            }
        }

        // One row more than asked for tells whether older notifications follow.
        const rows = await Notification.find(before ? { ...filter, createdAt: { $lt: before } } : filter)
            .sort({ createdAt: -1 })
            .skip(before ? 0 : page * size)
            .limit(size + 1);

        const totalElements = await Notification.countDocuments(filter);

        res.json({
            content: rows.slice(0, size).map(toApiShape),
            page,
            size,
            totalElements,
            totalPages: Math.ceil(totalElements / size),
            hasMore: rows.length > size
        });
    } catch (error) {
        res.status(500).json({ message: 'Server error' });
    }
};

export const getUnreadCount = async (req: Request, res: Response): Promise<void> => {
    try {
        const userId = req.user?.sub;
        if (!userId) {
            res.status(401).json({ message: 'Unauthorized' });
            return;
        }

        const count = await Notification.countDocuments({ userId, read: false });
        res.json({ count });
    } catch (error) {
        res.status(500).json({ message: 'Server error' });
    }
};

export const markRead = async (req: Request, res: Response): Promise<void> => {
    try {
        const userId = req.user?.sub;
        const notificationId = req.params.notificationId;
        
        if (!userId) {
            res.status(401).json({ message: 'Unauthorized' });
            return;
        }

        const notification = await Notification.findOne({ notificationId });
        
        if (!notification) {
            res.status(404).json({ message: 'Notification not found' });
            return;
        }

        if (notification.userId !== userId) {
            res.status(403).json({ message: 'Forbidden' });
            return;
        }

        notification.read = true;
        notification.readAt = new Date();
        await notification.save();

        res.json(toApiShape(notification));
    } catch (error) {
        res.status(500).json({ message: 'Server error' });
    }
};

export const markAllRead = async (req: Request, res: Response): Promise<void> => {
    try {
        const userId = req.user?.sub;
        
        if (!userId) {
            res.status(401).json({ message: 'Unauthorized' });
            return;
        }

        await Notification.updateMany(
            { userId, read: false },
            { $set: { read: true, readAt: new Date() } }
        );

        res.json({ message: 'All notifications marked as read' });
    } catch (error) {
        res.status(500).json({ message: 'Server error' });
    }
};
