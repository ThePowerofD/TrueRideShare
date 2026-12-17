export type Direction = 'to_work' | 'from_work';
export type AccessMode = 'code_approval' | 'email_domain';
export type MemberStatus = 'pending' | 'approved';
export type RequestStatus = 'pending' | 'accepted' | 'rejected' | 'cancelled' | 'completed';
export type MatchKind = 'near' | 'closer';
export type LngLat = [number, number];

export interface Workplace {
  id: string;
  name: string;
  lng: number;
  lat: number;
  role: 'admin' | 'member';
  status: MemberStatus;
  access_mode: AccessMode;
  allowed_domain: string | null;
  join_code: string | null;
}

export interface MyRoute {
  id: string;
  direction: Direction;
  depart_time: string;
  days: number[];
  seats: number;
  max_wait_min: number;
  zone_label: string;
  active: boolean;
  path_geojson: { type: 'LineString'; coordinates: LngLat[] };
}

export interface RouteMatch {
  route_id: string;
  driver_id: string;
  driver_name: string;
  depart_time: string;
  max_wait_min: number;
  zone_label: string;
  seats_left: number;
  distance_m: number;
  match_kind: MatchKind;
  closest_lng: number;
  closest_lat: number;
}

export interface MyRequest {
  id: string;
  my_role: 'rider' | 'driver';
  route_id: string;
  workplace_id: string;
  ride_date: string;
  status: RequestStatus;
  direction: Direction;
  depart_time: string;
  max_wait_min: number;
  route_zone: string;
  rider_zone: string;
  other_user_id: string;
  other_name: string | null;
}

export interface Profile {
  id: string;
  display_name: string;
  usual_shift: string | null;
}
