const NAME_MAX = 80;
const EMAIL_MAX = 120;
const MESSAGE_MAX = 2000;
const EMAIL_RE = /^[^\s@<>()[\],;:"]+@[^\s@<>()[\],;:"]+\.[^\s@<>()[\],;:]{2,}$/;

export const CONTACT_VALIDATION_MESSAGE =
  "Check the name, email, and message. Use a real email address, and write at least a short note.";

export function contactIsValid(input: { name: string; email: string; message: string }): boolean {
  const name = input.name.trim();
  const email = input.email.trim();
  const message = input.message.trim();
  return (
    name.length >= 2 &&
    name.length <= NAME_MAX &&
    email.length <= EMAIL_MAX &&
    EMAIL_RE.test(email) &&
    message.length >= 8 &&
    message.length <= MESSAGE_MAX
  );
}
