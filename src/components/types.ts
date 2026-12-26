export interface ProductItem {
  id: string;
  sku: string;
  brand: string;
  name: string;
  category: string;
  price: number;
  oldPrice: number | null;
  rating: number;
  stock: number;
  minStock: number;
  unit: string;
  supplier: string;
  img: string;
  whiteStage: boolean;
  tags: string;
  watched: boolean;
  createdAt: string;
}

export interface HistoryItem {
  id: string;
  sku: string;
  name: string;
  type: string;
  delta: string;
  note: string;
  actor: string;
  createdAt: string;
}

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: string;
}
