export type Member = {
  id: string;
  name: string;
  role: "admin" | "member";
  joined_at: string;
  left_at: string | null;
  upi_id: string | null;
};
export type Share = {
  member_id: string;
  share_minor: string;
  admin_override: boolean;
};
export type Expense = {
  id: string;
  title: string;
  amount_minor: string;
  payer_id: string;
  created_by: string;
  expense_date: string;
  category: string;
  split_type: "equal" | "exact";
  is_fixed_cost: boolean;
  notes: string;
  receipt_url: string | null;
  version: number;
  deleted_at: string | null;
  shares: Share[];
};
export type Stop = {
  id: string;
  kind: "origin" | "stop" | "destination";
  name: string;
  position: number;
  lat: number | null;
  lng: number | null;
  arrival_at: string | null;
  departure_at: string | null;
  stay_minutes: number | null;
  notes: string;
  mode_to_next: string | null;
  version: number;
};
export type Payment = {
  id: string;
  from_member: string;
  to_member: string;
  amount_minor: string;
};
export type Snapshot = {
  features?: { tips: boolean; places: boolean };
  me: string;
  trip: {
    id: string;
    name: string;
    origin_name: string;
    destination_name: string;
    base_currency: string;
    join_code: string;
    start_date: string;
    end_date: string;
    closed_at: string | null;
    status: "active" | "closed";
    timezone: string;
    revision: number;
    budget_minor: string | null;
    category_budgets: Record<string, string>;
    report_key: string;
  };
  members: Member[];
  stops: Stop[];
  expenses: Expense[];
  payments: Payment[];
  activity: {
    id: number;
    action: string;
    summary: string;
    created_at: string;
  }[];
};
