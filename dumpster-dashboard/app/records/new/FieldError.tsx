export default function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return <p className="pickup-error" id={id} role="alert">{message}</p>;
}
