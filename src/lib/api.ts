import { supabase } from './supabase';
import { toAppError, type ApiErrorLike } from './errors';
import { lineToEwkt } from './format';
import type {
  AccessMode, Direction, LngLat, MeetingPoint, MemberFeedback, MemberStatus, MyRequest, MyRoute, Profile, RouteMatch, Workplace,
} from './types';

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw toAppError(error);
  return data as T;
}

function check<T>(res: { data: T; error: ApiErrorLike | null }): T {
  if (res.error) throw toAppError(res.error);
  return res.data;
}

// Lugares de trabajo
export const myWorkplaces = () => rpc<Workplace[]>('my_workplaces');
export const createWorkplace = (name: string, [lng, lat]: LngLat, mode: AccessMode, domain: string | null) =>
  rpc<{ id: string }>('create_workplace', {
    p_name: name, p_lng: lng, p_lat: lat, p_access_mode: mode, p_allowed_domain: domain,
  });
export const joinWorkplace = (code: string) => rpc<MemberStatus>('join_workplace', { p_code: code });
export const pendingMembers = (workplaceId: string) =>
  rpc<{ user_id: string; display_name: string; requested_at: string }[]>('pending_members', { p_workplace: workplaceId });
export const reviewMember = (workplaceId: string, userId: string, approve: boolean) =>
  rpc<void>('review_member', { p_workplace: workplaceId, p_user: userId, p_approve: approve });
export const suspendMember = (workplaceId: string, userId: string, suspend: boolean) =>
  rpc<void>('suspend_member', { p_workplace: workplaceId, p_user: userId, p_suspend: suspend });
export const memberFeedbackSummary = (workplaceId: string) =>
  rpc<MemberFeedback[]>('member_feedback_summary', { p_workplace: workplaceId });
export const memberFeedback = (workplaceId: string, userId: string) =>
  rpc<{ rating: number; comment: string | null; created_at: string }[]>('member_feedback', { p_workplace: workplaceId, p_user: userId });
export const workplaceDeletePreview = async (workplaceId: string) =>
  (await rpc<{ members: number; routes: number; open_requests: number }[]>('workplace_delete_preview', { p_workplace: workplaceId }))[0];
export const deleteWorkplace = (workplaceId: string, confirmName: string) =>
  rpc<void>('delete_workplace', { p_workplace: workplaceId, p_confirm_name: confirmName });
export const regenerateCode = (workplaceId: string) => rpc<string>('regenerate_join_code', { p_workplace: workplaceId });

// Perfil
export async function getProfile(userId: string): Promise<Profile | null> {
  return check(await supabase.from('profiles').select('id, display_name, usual_shift').eq('id', userId).maybeSingle());
}
export async function saveProfile(userId: string, displayName: string, shift: string) {
  check(await supabase.from('profiles').upsert({ id: userId, display_name: displayName, usual_shift: shift || null }));
}
export async function getMyWhatsapp(userId: string): Promise<string> {
  const row = check(await supabase.from('profile_contacts').select('whatsapp').eq('user_id', userId).maybeSingle());
  return row?.whatsapp ?? '';
}
export async function saveMyWhatsapp(userId: string, whatsapp: string) {
  check(await supabase.from('profile_contacts').upsert({ user_id: userId, whatsapp: whatsapp.trim() || null }));
}
export const deleteMyAccount = () => rpc<void>('delete_my_account');

// Rutas
export const myRoutes = (workplaceId: string) => rpc<MyRoute[]>('my_routes', { p_workplace: workplaceId });
export interface NewRoute {
  workplaceId: string;
  direction: Direction;
  departTime: string;
  days: number[];
  seats: number;
  maxWaitMin: number;
  zoneLabel: string;
  meetingPoints: MeetingPoint[];
  path: LngLat[];
}
export async function createRoute(r: NewRoute) {
  check(await supabase.from('routes').insert({
    workplace_id: r.workplaceId,
    direction: r.direction,
    depart_time: r.departTime,
    days: r.days,
    seats: r.seats,
    max_wait_min: r.maxWaitMin,
    zone_label: r.zoneLabel,
    meeting_points: r.meetingPoints,
    path: lineToEwkt(r.path),
  }));
}
export async function setRouteActive(id: string, active: boolean) {
  check(await supabase.from('routes').update({ active }).eq('id', id));
}
export async function deleteRoute(id: string) {
  check(await supabase.from('routes').delete().eq('id', id));
}

// Buscar y pedir
export interface SearchParams {
  workplaceId: string;
  direction: Direction;
  date: string;
  time: string;
  marginMin: number;
  point: LngLat;
  maxWalkM: number;
  /** Tu ruta del sitio a tu destino; con ella la app calcula dónde te bajas. */
  riderPath?: LngLat[];
  toleranceM?: number;
}
export const matchRoutes = (s: SearchParams) =>
  rpc<RouteMatch[]>('match_routes', {
    p_workplace: s.workplaceId, p_direction: s.direction, p_date: s.date, p_time: s.time,
    p_margin_min: s.marginMin, p_lng: s.point[0], p_lat: s.point[1], p_max_walk_m: s.maxWalkM,
    p_rider_path: s.riderPath && s.riderPath.length > 1 ? lineToEwkt(s.riderPath) : null,
    p_tolerance_m: s.toleranceM ?? 200,
  });
export interface RideRequestInput {
  routeId: string;
  dates: string[];
  destination: LngLat;
  zoneLabel: string;
  dropoff: LngLat | null;
  meetingLabel: string | null;
  message: string;
}
export const requestRide = (q: RideRequestInput) =>
  rpc<unknown[]>('request_ride', {
    p_route: q.routeId, p_dates: q.dates, p_lng: q.destination[0], p_lat: q.destination[1], p_zone_label: q.zoneLabel,
    p_dropoff_lng: q.dropoff?.[0] ?? null, p_dropoff_lat: q.dropoff?.[1] ?? null,
    p_meeting_label: q.meetingLabel, p_message: q.message.trim() || null,
  });

// Solicitudes
export const myRequests = () => rpc<MyRequest[]>('my_requests');
export const respondRequest = (id: string, accept: boolean) => rpc('respond_request', { p_request: id, p_accept: accept });
export const cancelRequest = (id: string) => rpc('cancel_request', { p_request: id });
export const getContact = (otherUserId: string) => rpc<string | null>('get_contact', { p_other: otherUserId });
export const leaveFeedback = (requestId: string, rating: number, comment: string) =>
  rpc<void>('leave_feedback', { p_request: requestId, p_rating: rating, p_comment: comment.trim() || null });
export async function reportUser(workplaceId: string, reportedId: string, reason: string, block: boolean) {
  check(await supabase.from('reports').insert({ workplace_id: workplaceId, reported_id: reportedId, reason, block }));
}
