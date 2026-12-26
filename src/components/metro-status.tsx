import {
  METRO_CONFIRMATION,
  METRO_VALIDATION_MESSAGE,
  type MetroFormStatus,
} from "@/lib/metro-request";

export function MetroStatusMessages({ status }: { status: MetroFormStatus }) {
  if (status === "sent") {
    return (
      <p className="status-badge badge-ok" role="status">
        {METRO_CONFIRMATION}
      </p>
    );
  }
  if (status === "invalid") return <p className="field-error">{METRO_VALIDATION_MESSAGE}</p>;
  if (status === "limited") {
    return <p className="field-error">Too many requests were sent recently. Please try again later.</p>;
  }
  if (status === "error") {
    return <p className="field-error">We could not save that request yet. Please try again later.</p>;
  }
  return null;
}
