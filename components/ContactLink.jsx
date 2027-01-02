/** Mail link to the studio. Hidden until NEXT_PUBLIC_CONTACT_EMAIL is set. */
export default function ContactLink({ subject, className = "btn btn-quiet", children = "Contact the Studio" }) {
  const email = process.env.NEXT_PUBLIC_CONTACT_EMAIL;
  if (!email) return null;
  return <a href={`mailto:${email}${subject ? `?subject=${encodeURIComponent(subject)}` : ""}`} className={className}>{children}</a>;
}
