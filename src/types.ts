import type { Product } from "./components/ProductImageGallery";

export interface Address {
  latitude?: number;
  longitude?: number;
  region?: string;
  district?: string;
  street?: string;
  house?: string;
  apartment?: string;
  landmark?: string;
  formatted_address?: string;
  delivery_provider?: string;
  delivery_type?: string;
  branch_code?: string;
  branch_name?: string;
  branch_phone?: string;
  branch_hours?: BtsBranch["hours"];
}

export interface CartItem {
  product: Product;
  size: string;
  color: string;
  quantity: number;
}


export interface BtsBranch {
  code: string;
  region: string;
  district: string;
  name: string;
  address: string;
  landmark: string;
  hours: {
    weekdays: string;
    saturday: string;
    sunday: string;
    lunch: string;
  };
  phone: string;
}
