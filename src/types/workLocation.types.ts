export interface IWorkLocation {
  id: string;
  vibhagId: string;
  locationName: string;
  latitude: number;
  longitude: number;
  geofenceRadiusMeters: number;
  street?: string;
  city?: string;
  state?: string;
  pincode?: string;
  isActive: boolean;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface IWorkLocationCreateInput {
  vibhagId: string;
  locationName: string;
  latitude: number;
  longitude: number;
  geofenceRadiusMeters?: number;
  street?: string;
  city?: string;
  state?: string;
  pincode?: string;
}

export interface IWorkLocationUpdateInput {
  locationName?: string;
  latitude?: number;
  longitude?: number;
  geofenceRadiusMeters?: number;
  street?: string;
  city?: string;
  state?: string;
  pincode?: string;
  isActive?: boolean;
}

export interface IWorkLocationResponse {
  id: string;
  vibhag_id: string;
  vibhagId: string;
  location_name: string;
  locationName: string;
  name: string;
  latitude: number;
  longitude: number;
  geofence_radius_meters: number;
  geofenceRadiusMeters: number;
  radius: number;
  street?: string;
  city?: string;
  state?: string;
  pincode?: string;
  address: string;
  is_active: boolean;
  isActive: boolean;
  created_by: string;
  createdBy: string;
  created_at: string;
  createdAt: string;
  updated_at: string;
  updatedAt: string;
}