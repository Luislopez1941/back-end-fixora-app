/** Valores permitidos en API (inglés) para `User.individual_service_delivery_mode`. */
export const INDIVIDUAL_SERVICE_DELIVERY_MODES = [
  'home',
  'on_site',
  'both',
] as const;

export type IndividualServiceDeliveryMode =
  (typeof INDIVIDUAL_SERVICE_DELIVERY_MODES)[number];
