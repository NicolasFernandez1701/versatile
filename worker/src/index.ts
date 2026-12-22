import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { buildPushHTTPRequest } from '@pushforge/builder';

interface Env {
  SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  VAPID_PRIVATE_KEY: string; // JWK string for @pushforge/builder
  STUDIO_TIMEZONE: string;
}

interface PushSubscription {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh_key: string;
  auth_key: string;
}

interface EnrollmentRow {
  id?: string;
  student_id: string;
  class_id: string;
  classes: {
    id?: string;
    activity_name: string;
    start_time: string;
    teacher_id: string;
  } | null;
}

interface ProfileRow {
  id: string;
  full_name: string | null;
}

export function buildDailySummaryPayload(
  count: number,
  classNames: string[]
): { title: string; body: string } {
  return {
    title: 'Resumen del día',
    body: `Hoy tenés ${count} clase(s): ${classNames.join(', ')}`,
  };
}

const DEFAULT_STUDIO_TIMEZONE = 'America/Argentina/Buenos_Aires';

function getLocalDateTime(date: Date, timeZone: string): { date: string; time: string } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);

  const values: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      values[part.type] = part.value;
    }
  }

  return {
    date: `${values.year}-${values.month}-${values.day}`,
    time: `${values.hour}:${values.minute}:${values.second}`,
  };
}

export function getPreClassWindow(
  now: Date,
  timeZone: string = DEFAULT_STUDIO_TIMEZONE
): { today: string; nowTime: string; laterTime: string } {
  const sixtyMinLater = new Date(now.getTime() + 60 * 60000);
  const current = getLocalDateTime(now, timeZone);
  const later = getLocalDateTime(sixtyMinLater, timeZone);
  return {
    today: current.date,
    nowTime: current.time,
    laterTime: later.time,
  };
}

export function buildPreClassReminderPayload(
  className: string,
  startTime: string
): { title: string; body: string } {
  return {
    title: '¡Tu clase empieza pronto!',
    body: `${className} empieza a las ${startTime.slice(0, 5)}`,
  };
}

export function getPlanExpirationMilestoneDates(now: Date): string[] {
  return [1, 3, 7].map((days) => {
    const target = new Date(now);
    target.setDate(target.getDate() + days);
    return target.toISOString().split('T')[0];
  });
}

export function buildPlanExpirationPayload(days: number): { title: string; body: string } {
  return {
    title: 'Tu plan está por vencer',
    body: `Tu plan vence en ${days} día(s). Renová para seguir disfrutando.`,
  };
}

export default {
  async scheduled(_event: ScheduledEvent, env: Env): Promise<void> {
    const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
    const privateJWK = env.VAPID_PRIVATE_KEY;

    await sendDailySummaries(supabase, privateJWK, env.STUDIO_TIMEZONE);
    await sendPreClassReminders(supabase, privateJWK, env.STUDIO_TIMEZONE);
    await sendPlanExpirationAlerts(supabase, privateJWK);
  },
};

export async function sendDailySummaries(
  supabase: SupabaseClient,
  privateJWK: string,
  timezone: string
): Promise<void> {
  const now = new Date();
  const currentHour = now.toLocaleString('en-US', {
    timeZone: timezone,
    hour: '2-digit',
    hour12: false,
  });

  if (currentHour !== '08') return;

  const today = now.toLocaleDateString('en-CA', { timeZone: timezone });

  const { data: enrollments, error } = await supabase
    .from('enrollments')
    .select('student_id, class_id, classes!inner(activity_name, start_time, teacher_id)')
    .eq('reservation_date', today);

  if (error) {
    console.error('[sendDailySummaries] Failed to query enrollments', error);
    return;
  }

  if (!enrollments?.length) return;

  const userClasses = new Map<string, { count: number; classNames: string[] }>();

  for (const e of enrollments as EnrollmentRow[]) {
    const className = e.classes?.activity_name ?? '';

    const studentClasses = userClasses.get(e.student_id) ?? { count: 0, classNames: [] };
    studentClasses.count++;
    studentClasses.classNames.push(className);
    userClasses.set(e.student_id, studentClasses);

    if (e.classes?.teacher_id) {
      const teacherClasses = userClasses.get(e.classes.teacher_id) ?? { count: 0, classNames: [] };
      teacherClasses.count++;
      teacherClasses.classNames.push(className);
      userClasses.set(e.classes.teacher_id, teacherClasses);
    }
  }

  for (const [userId, info] of userClasses) {
    if (info.count === 0) continue;

    const { title, body } = buildDailySummaryPayload(info.count, info.classNames);

    const { error: insertErr } = await supabase.from('notifications').insert({
      user_id: userId,
      type: 'daily_summary',
      title,
      body,
    });

    if (insertErr) {
      console.error(`[sendDailySummaries] Failed to insert notification for user ${userId}`, insertErr);
      continue;
    }

    await sendPush(supabase, userId, { title, body }, privateJWK);
  }
}

export async function sendPreClassReminders(
  supabase: SupabaseClient,
  privateJWK: string,
  timeZone: string = DEFAULT_STUDIO_TIMEZONE
): Promise<void> {
  const now = new Date();
  const { today, nowTime, laterTime } = getPreClassWindow(now, timeZone);

  const { data: enrollments, error } = await supabase
    .from('enrollments')
    .select('id, student_id, class_id, classes!inner(id, activity_name, start_time, teacher_id)')
    .eq('reservation_date', today)
    .gte('classes.start_time', nowTime)
    .lte('classes.start_time', laterTime);

  if (error) {
    console.error('[sendPreClassReminders] Failed to query enrollments', error);
    return;
  }

  if (!enrollments?.length) return;

  for (const e of enrollments as EnrollmentRow[]) {
    const className = e.classes?.activity_name ?? 'Clase';
    const startTime = e.classes?.start_time ?? '';
    const { title, body } = buildPreClassReminderPayload(className, startTime);

    await insertAndPush(supabase, e.student_id, 'pre_class_reminder', title, body, e.class_id, privateJWK);

    if (e.classes?.teacher_id && e.classes.teacher_id !== e.student_id) {
      await insertAndPush(
        supabase,
        e.classes.teacher_id,
        'pre_class_reminder',
        title,
        body,
        e.class_id,
        privateJWK
      );
    }
  }
}

export async function sendPlanExpirationAlerts(
  supabase: SupabaseClient,
  privateJWK: string
): Promise<void> {
  const now = new Date();

  for (const days of [1, 3, 7]) {
    const target = new Date(now);
    target.setDate(target.getDate() + days);
    const targetDateStr = target.toISOString().split('T')[0];

    const { data: profiles, error } = await supabase
      .from('profiles')
      .select('id, full_name')
      .eq('plan_expiration_date', targetDateStr)
      .eq('role', 'student');

    if (error) {
      console.error(`[sendPlanExpirationAlerts] Failed to query profiles for ${days}-day milestone`, error);
      continue;
    }

    if (!profiles?.length) continue;

    const { title, body } = buildPlanExpirationPayload(days);

    for (const p of profiles as ProfileRow[]) {
      await insertAndPush(supabase, p.id, 'plan_expiration', title, body, null, privateJWK);
    }
  }
}

async function insertAndPush(
  supabase: SupabaseClient,
  userId: string,
  type: 'daily_summary' | 'pre_class_reminder' | 'plan_expiration',
  title: string,
  body: string,
  referenceId: string | null,
  privateJWK: string
): Promise<void> {
  const { error } = await supabase.from('notifications').insert({
    user_id: userId,
    type,
    title,
    body,
    reference_id: referenceId,
  });

  if (error) {
    console.error(`[insertAndPush] Failed to insert ${type} notification for user ${userId}`, error);
    return;
  }

  await sendPush(supabase, userId, { title, body }, privateJWK);
}

export async function sendPush(
  supabase: SupabaseClient,
  userId: string,
  payload: { title: string; body: string; url?: string },
  privateJWK: string
): Promise<void> {
  const { data: subs, error } = await supabase.from('push_subscriptions').select('*').eq('user_id', userId);

  if (error) {
    console.error(`[sendPush] Failed to query subscriptions for user ${userId}`, error);
    return;
  }

  if (!subs?.length) return;

  for (const sub of subs as PushSubscription[]) {
    try {
      const request = await buildPushHTTPRequest({
        privateJWK,
        message: {
          payload,
          adminContact: 'mailto:admin@versa.club',
        },
        subscription: {
          endpoint: sub.endpoint,
          keys: { p256dh: sub.p256dh_key, auth: sub.auth_key },
        },
      });

      const response = await fetch(request.endpoint, {
        method: 'POST',
        headers: request.headers,
        body: request.body,
      });

      if (response.status === 410 || response.status === 404) {
        const { error: deleteError } = await supabase
          .from('push_subscriptions')
          .delete()
          .eq('id', sub.id);
        if (deleteError) {
          console.error(`[sendPush] Failed to delete stale subscription ${sub.id}`, deleteError);
        }
      }
    } catch (err) {
      console.error(`[sendPush] Failed to send push for subscription ${sub.id}`, err);
    }
  }
}
