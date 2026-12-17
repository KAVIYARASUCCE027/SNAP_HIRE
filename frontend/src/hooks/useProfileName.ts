import { useEffect } from 'react';
import useAuthStore, { type User } from '../store/authStore';
import { userService } from '../api/userService';

/**
 * auth-service's login response carries no names (they live in user-service), so after a normal
 * login the header showed a "?" avatar with the raw email and dashboards greeted the user as
 * "there". When the signed-in user has no first name yet, fill name and avatar in from
 * user-service once.
 */
export const useProfileName = (): void => {
  const userId = useAuthStore((s) => s.user?.id);
  const hasName = useAuthStore((s) => Boolean(s.user?.firstName));
  const updateUser = useAuthStore((s) => s.updateUser);

  useEffect(() => {
    if (!userId || hasName) return;
    let cancelled = false;
    userService.getMe()
      .then((me) => {
        if (cancelled || !me) return;
        const updates: Partial<User> = {};
        if (me.firstName) updates.firstName = me.firstName;
        if (me.lastName) updates.lastName = me.lastName;
        if (me.profileImageUrl) updates.avatarUrl = me.profileImageUrl;
        if (Object.keys(updates).length > 0) updateUser(updates);
      })
      .catch(() => { /* no profile yet — the header keeps showing the email */ });
    return () => { cancelled = true; };
  }, [userId, hasName, updateUser]);
};
