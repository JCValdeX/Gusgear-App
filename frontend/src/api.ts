export type Role = 'owner' | 'manager' | 'cashier'
export type Currency = 'MXN' | 'USD'

export type Me = {
  id: string
  email: string
  name: string
  is_platform_admin: boolean
  businesses: { id: string; name: string; role: Role; is_active: boolean }[]
}

export type BusinessSettings = {
  name: string
  currency: Currency
  timezone: string
  business_type: string
  phone: string
  address: string
  /** Si se cobra comisión de la terminal. Apagada, el % se guarda pero no se aplica. */
  card_fee_enabled: boolean
  /** Comisión de la terminal por pago con tarjeta, en centésimas de por ciento (350 = 3.5 %). */
  card_fee_bp: number
  /** Si la comisión se suma a lo que paga el cliente. */
  card_fee_to_customer: boolean
}
export type Business = BusinessSettings & { id: string; slug: string; role: Role }
export type Member = { user_id: string; name: string; email: string; role: Role }
export type Invitation = {
  id: string
  email: string
  name: string
  role: Role
  expires_at: string
  created_at: string
}
export type CreatedInvitation = Invitation & { invite_url: string; email_sent: boolean }

export type InvitationPreview = {
  business_id: string
  business_name: string
  email: string
  name: string
  role: Role
  has_account: boolean
}

export type AdminBusiness = Omit<Business, 'role'> & {
  is_active: boolean
  created_at: string
  owners: Member[]
  pending_owner_invitations: Invitation[]
}

export type Category = { id: string; name: string }
export type ProductInput = {
  name: string
  description: string
  price_cents: number
  category_id: string | null
  is_available: boolean
}
export type Product = ProductInput & { id: string; photo_id: string | null }

export type PaymentMethod = 'cash' | 'card' | 'transfer'
export type OrderKind = 'here' | 'to_go'
export type Register = {
  session: { id: string; opened_at: string; opened_by: string; opening_cash_cents: number } | null
  sales_cents: number
  suggested_opening_cents: number | null
  now: string
}
export type OrderItem = {
  product_id: string | null
  name: string
  unit_price_cents: number
  quantity: number
  note: string
}
export type Order = {
  id: string
  number: number
  label: string
  kind: OrderKind
  status: 'open' | 'closed' | 'cancelled'
  total_cents: number
  created_at: string
  ready_at: string | null
  closed_at: string | null
  payment_method: PaymentMethod | null
  paid_at: string | null
  cash_received_cents: number | null
  /** Tarjeta: lo que se sumó al cliente (ya va en total_cents) y lo que se queda la terminal. */
  card_surcharge_cents: number
  card_fee_cents: number
  items: OrderItem[]
}
export type OrderInput = {
  label: string
  kind: OrderKind
  items: { product_id: string; quantity: number; note: string }[]
}

export type CashSummary = {
  opening_cash_cents: number
  cash_sales_cents: number
  card_sales_cents: number
  transfer_sales_cents: number
  total_sales_cents: number
  /** Lo que se quedó la terminal por los pagos con tarjeta. */
  card_fees_cents: number
  expected_cash_cents: number
  orders_count: number
}
export type OpenCashSummary = CashSummary & {
  opened_at: string
  opened_by: string
  unpaid_orders: number
}
export type CashCut = CashSummary & {
  id: string
  opened_at: string
  closed_at: string
  opened_by: string
  closed_by: string
  counted_cash_cents: number
  difference_cents: number
  notes: string
}
export type CashCutDetail = { cut: CashCut; orders: Order[] }
export type CashCuts = { cuts: CashCut[]; total_sales_cents: number; difference_cents: number }

export const PAYMENT_NAMES: Record<PaymentMethod, string> = {
  cash: 'efectivo',
  card: 'tarjeta',
  transfer: 'transferencia',
}

export const ROLE_NAMES: Record<Role, string> = {
  owner: 'Dueño',
  manager: 'Encargado',
  cashier: 'Cajero',
}

export class ApiError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

export async function api<T>(method: Method, path: string, body?: unknown): Promise<T> {
  let response: Response
  try {
    response = await fetch(`/api${path}`, {
      method,
      // Las fotos van tal cual; lo demás, como JSON.
      headers:
        body === undefined
          ? undefined
          : { 'Content-Type': body instanceof Blob ? body.type : 'application/json' },
      body: body === undefined || body instanceof Blob ? body : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, 'No hay conexión. Revisa tu internet y vuelve a intentar')
  }
  if (response.status === 204) return undefined as T

  const data = await response.json().catch(() => null)
  if (response.ok) return data as T
  // Los errores de validación de FastAPI llegan como lista, no como texto.
  const detail =
    typeof data?.detail === 'string'
      ? data.detail
      : response.status === 422
        ? 'Revisa los datos: hay un campo vacío o mal escrito'
        : 'Algo falló en el servidor. Vuelve a intentar'
  throw new ApiError(response.status, detail)
}

/** Ticket digital que ve el cliente, sin cuenta. */
export type PublicTicket = {
  business_name: string
  business_address: string
  business_phone: string
  currency: Currency
  timezone: string
  number: number
  label: string
  kind: OrderKind
  total_cents: number
  payment_method: PaymentMethod
  paid_at: string
  cash_received_cents: number | null
  card_surcharge_cents: number
  items: { name: string; unit_price_cents: number; quantity: number; note: string }[]
  /** Después de esta fecha el enlace deja de funcionar. */
  expires_at: string
}

export type ReportKind = 'problem' | 'idea' | 'question'
export type ReportArea = 'caja' | 'menu' | 'resumen' | 'equipo' | 'otro'
export type Report = {
  id: string
  kind: ReportKind
  area: ReportArea
  message: string
  status: 'open' | 'resolved'
  reply: string
  created_at: string
  resolved_at: string | null
}
export type AdminReport = Report & {
  business_id: string
  business_name: string
  author_name: string | null
  author_email: string | null
}

export const REPORT_KINDS: Record<ReportKind, string> = {
  problem: 'Algo no funciona',
  idea: 'Tengo una idea',
  question: 'Tengo una duda',
}
export const REPORT_AREAS: Record<ReportArea, string> = {
  caja: 'Caja',
  menu: 'Menú',
  resumen: 'Resumen',
  equipo: 'Equipo y acceso',
  otro: 'Otra cosa',
}
