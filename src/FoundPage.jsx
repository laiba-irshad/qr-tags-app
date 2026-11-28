import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { addDoc, collection, doc, getDoc, serverTimestamp } from "firebase/firestore";
import { db } from "./firebase";

export default function FoundPage() {
  // This public page loads a tag and shows only the contact methods its owner chose to share.
  const { id } = useParams();
  const [tag, setTag] = useState(undefined);
  const [loadError, setLoadError] = useState("");
  const [message, setMessage] = useState({ name: "", contact: "", text: "" });
  const [sent, setSent] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const whatsAppPhone = tag?.whatsAppPhone || (tag?.allowWhatsApp ? tag.publicPhone : "");
  const ownerNumbers = [];
  if (tag?.allowCall && tag.publicPhone) {
    ownerNumbers.push({ label: "Call", phone: tag.publicPhone });
  }
  if (tag?.allowWhatsApp && whatsAppPhone) {
    const sameNumber = ownerNumbers.find((entry) => entry.phone === whatsAppPhone);
    if (sameNumber) {
      sameNumber.label = "Call or WhatsApp";
    } else {
      ownerNumbers.push({ label: "WhatsApp", phone: whatsAppPhone });
    }
  }
  const instagramUrl = /^https?:\/\/(www\.)?instagram\.com\/.+/i.test(tag?.instagramUrl || "")
    ? tag.instagramUrl
    : "";
  let instagramUsername = "";
  if (instagramUrl) {
    try {
      const username = new URL(instagramUrl).pathname.split("/").filter(Boolean)[0] || "";
      if (/^[A-Za-z0-9._]{1,30}$/.test(username)) instagramUsername = username;
    } catch {
      instagramUsername = "";
    }
  }

  useEffect(() => {
    let active = true;
    getDoc(doc(db, "tags", id))
      .then((snapshot) => {
        if (active) setTag(snapshot.exists() ? snapshot.data() : null);
      })
      .catch((error) => {
        if (active) setLoadError(`Could not load this tag: ${error.message}`);
      });
    return () => { active = false; };
  }, [id]);

  async function send(event) {
    // Finder messages are stored privately under the scanned tag for its owner to review.
    event.preventDefault();
    setSending(true);
    setSendError("");
    try {
      await addDoc(collection(db, "tags", id, "messages"), {
        name: message.name.trim(),
        contact: message.contact.trim(),
        text: message.text.trim(),
        handled: false,
        createdAt: serverTimestamp(),
      });
      setSent(true);
    } catch (error) {
      setSendError(`Your message could not be sent: ${error.message}. Please try again.`);
    } finally {
      setSending(false);
    }
  }

  if (loadError) return <main className="page"><p className="notice notice-error">{loadError}</p></main>;
  if (tag === undefined) return <main className="page"><p className="muted">Loading this tag…</p></main>;
  if (!tag) return <main className="page"><section className="found-card center"><span className="hero-icon">?</span><h1>Tag not found</h1><p className="muted">This QR code may be invalid, or the tag may have been deactivated.</p></section></main>;

  return (
    <main className="page found-page">
      <header className="found-brand"><a className="brand" href="/">⌕ <span>QR Finder Tags</span></a></header>
      <section className="found-card">
        <div className="found-icon">✓</div>
        <p className="eyebrow">THANK YOU FOR SCANNING</p>
        <h1>Want to get<br />in touch?</h1>
        <p className="found-copy">This contact tag belongs to <strong>{tag.ownerName}</strong>. Choose a way to reach them.</p>
        {ownerNumbers.length > 0 && (
          <div className="owner-phone">
            <h2>Owner&apos;s number</h2>
            {ownerNumbers.map(({ label, phone }) => (
              <p key={label}>
                <span>{label}</span>
                <a href={`tel:+${phone}`}>+{phone}</a>
              </p>
            ))}
          </div>
        )}
        <div className="contact-actions">
          {tag.allowCall && tag.publicPhone && <a className="button" href={`tel:+${tag.publicPhone}`}>Call the owner</a>}
          {tag.allowWhatsApp && whatsAppPhone && (
            <a className="button button-whatsapp" href={`https://wa.me/${whatsAppPhone}?text=${encodeURIComponent("Hello, I scanned your QR contact tag.")}`} target="_blank" rel="noreferrer">
              Message on WhatsApp
            </a>
          )}
          {instagramUrl && <a className="button button-secondary" href={instagramUrl} target="_blank" rel="noreferrer">Visit Instagram</a>}
          {tag.allowInstagramDM && instagramUsername && (
            <a className="button button-secondary" href={`https://ig.me/m/${encodeURIComponent(instagramUsername)}`} target="_blank" rel="noreferrer">
              Message on Instagram
            </a>
          )}
        </div>
        <div className="privacy-note">The owner chooses which contact details to share. Your contact details will only be shared with the owner when you send a message.</div>
        <div className="form-heading"><h2>Send the owner a message</h2><p>Tell them how they can reach you.</p></div>
        {sent ? (
          <div className="success-state"><span>✓</span><h3>Message sent!</h3><p>Thank you. The owner can now reach you using the contact details you provided.</p></div>
        ) : (
          <form className="finder-form" onSubmit={send}>
            <label>Your name <span className="muted">(optional)</span>
              <input maxLength={60} placeholder="Name" value={message.name} onChange={(event) => setMessage({ ...message, name: event.target.value })} />
            </label>
            <label>Your phone or email
              <input required maxLength={120} placeholder="So the owner can get back to you" value={message.contact} onChange={(event) => setMessage({ ...message, contact: event.target.value })} />
            </label>
            <label>Message
              <textarea required maxLength={400} rows={4} placeholder="Write your message here." value={message.text} onChange={(event) => setMessage({ ...message, text: event.target.value })} />
            </label>
            {sendError && <p className="notice notice-error">{sendError}</p>}
            <button className="button button-large" disabled={sending}>{sending ? "Sending…" : "Send message"}</button>
          </form>
        )}
      </section>
      <footer className="footer">QR Finder <span>·</span> A simple way to connect.</footer>
    </main>
  );
}
