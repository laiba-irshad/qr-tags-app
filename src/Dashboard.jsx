import { useEffect, useState } from "react";
import { onAuthStateChanged, signInWithPopup, signOut } from "firebase/auth";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { QRCodeCanvas, QRCodeSVG } from "qrcode.react";
import { auth, db, provider } from "./firebase";

function TagCard({ tag, onDelete, onUpdate, onError, busy }) {
  // Each card manages one QR link, its public contact settings, and finder messages.
  const [messages, setMessages] = useState([]);
  const [messageError, setMessageError] = useState("");
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [qrMessage, setQrMessage] = useState("");
  const [details, setDetails] = useState({
    ownerName: tag.ownerName,
    phone: tag.publicPhone || "",
    whatsAppPhone:
      tag.whatsAppPhone || (tag.allowWhatsApp ? tag.publicPhone || "" : ""),
    instagramUrl: tag.instagramUrl || "",
    allowCall: tag.allowCall,
    allowWhatsApp: tag.allowWhatsApp,
    allowInstagramDM: tag.allowInstagramDM === true,
  });
  const url = `${location.origin}/t/${tag.id}`;

  useEffect(
    () =>
      onSnapshot(
        collection(db, "tags", tag.id, "messages"),
        (snapshot) => {
          setMessages(
            snapshot.docs.map((message) => ({
              id: message.id,
              ...message.data(),
            })),
          );
          setMessageError("");
        },
        (error) => setMessageError(error.message),
      ),
    [tag.id],
  );

  async function markHandled(messageId) {
    try {
      await updateDoc(doc(db, "tags", tag.id, "messages", messageId), {
        handled: true,
      });
    } catch (error) {
      onError(`Could not update the report: ${error.message}`);
    }
  }

  async function saveDetails(event) {
    event.preventDefault();
    const phone = details.phone.replace(/\D/g, "");
    const whatsAppPhone = details.whatsAppPhone.replace(/\D/g, "");
    if (details.allowCall && !/^\d{7,15}$/.test(phone)) {
      onError("Enter a valid phone number with country code to enable calls.");
      return;
    }
    if (details.allowWhatsApp && !/^\d{7,15}$/.test(whatsAppPhone)) {
      onError("Enter a valid WhatsApp number with country code.");
      return;
    }
    if (
      details.instagramUrl &&
      !/^https?:\/\/(www\.)?instagram\.com\/.+/i.test(details.instagramUrl)
    ) {
      onError(
        "Enter a valid Instagram profile link starting with https://instagram.com/.",
      );
      return;
    }
    if (details.allowInstagramDM && !details.instagramUrl.trim()) {
      onError("Add your Instagram profile link to enable Instagram messages.");
      return;
    }
    setSaving(true);
    const updated = await onUpdate(tag, {
      ownerName: details.ownerName.trim(),
      publicPhone: details.allowCall ? phone : "",
      whatsAppPhone: details.allowWhatsApp ? whatsAppPhone : "",
      instagramUrl: details.instagramUrl.trim(),
      allowCall: details.allowCall,
      allowWhatsApp: details.allowWhatsApp,
      allowInstagramDM: details.allowInstagramDM,
    });
    setSaving(false);
    if (updated) setEditing(false);
  }

  function printTag() {
    const printWindow = window.open("", "_blank", "popup,width=400,height=400");
    if (!printWindow) {
      onError(
        "Your browser blocked the print window. Allow pop-ups and try again.",
      );
      return;
    }

    Promise.resolve()
      .then(() => getQrBlob())
      .then((blob) => {
        const imageUrl = URL.createObjectURL(blob);
        printWindow.addEventListener(
          "afterprint",
          () => {
            URL.revokeObjectURL(imageUrl);
            printWindow.close();
          },
          { once: true },
        );
        printWindow.document.open();
        printWindow.document.write(`<!doctype html>
        <html>
          <head>
            <meta charset="utf-8">
            <title>Print QR code</title>
            <style>
              @page { size: 1.5in 1.1in; margin: 0; }
              html, body { width: 1.5in; height: 1.1in; margin: 0; }
              body { display: grid; place-items: center; }
              img { display: block; max-width: 1.5in; max-height: 1.1in; width: auto; height: auto; }
            </style>
          </head>
          <body><img src="${imageUrl}" alt="QR code"></body>
        </html>`);
        printWindow.document.close();

        const image = printWindow.document.querySelector("img");
        const openPrintDialog = () => {
          if (printWindow.closed) return;
          window.setTimeout(() => {
            if (printWindow.closed) return;
            printWindow.focus();
            printWindow.print();
          }, 100);
        };
        const handleImageError = () => {
          URL.revokeObjectURL(imageUrl);
          printWindow.close();
          onError("Could not load the QR code for printing.");
        };
        if (image.complete) {
          if (image.naturalWidth > 0) openPrintDialog();
          else handleImageError();
          return;
        }
        image.addEventListener("load", openPrintDialog, { once: true });
        image.addEventListener("error", handleImageError, { once: true });
      })
      .catch((error) => {
        if (!printWindow.closed) printWindow.close();
        onError(`Could not print the QR code: ${error.message}`);
      });
  }

  // Keep a compact 0.3 cm gap around the QR and the optional side message.
  function getQrBlob() {
    const qrCanvas = document.getElementById(`qrpng-${tag.id}`);
    if (!(qrCanvas instanceof HTMLCanvasElement)) {
      throw new Error("The QR code image is not available.");
    }

    const cmInPixels = 96 / 2.54;
    const padding = Math.round(0.3 * cmInPixels);
    const messageGap = Math.round(0.3 * cmInPixels);
    const messageFontSize = 28;
    const messageLineWidth = 32;
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("Could not prepare the QR code image.");
    }

    const message = qrMessage.trim();
    const lines = [];
    if (message) {
      const maxWidth = qrCanvas.height - padding * 2;
      context.font = `600 ${messageFontSize}px Arial, sans-serif`;

      for (const word of message.split(/\s+/)) {
        const currentLine = lines[lines.length - 1];
        if (!currentLine) {
          if (context.measureText(word).width <= maxWidth) {
            lines.push(word);
            continue;
          }
        }
        const candidate = currentLine ? `${currentLine} ${word}` : word;
        if (context.measureText(candidate).width <= maxWidth) {
          lines[lines.length - 1] = candidate;
          continue;
        }

        if (context.measureText(word).width <= maxWidth) {
          lines.push(word);
          continue;
        }

        let chunk = "";
        for (const character of Array.from(word)) {
          if (
            chunk &&
            context.measureText(chunk + character).width > maxWidth
          ) {
            lines.push(chunk);
            chunk = "";
          }
          chunk += character;
        }
        if (chunk) lines.push(chunk);
      }
    }

    canvas.width =
      qrCanvas.width +
      padding * 2 +
      (lines.length ? messageGap + lines.length * messageLineWidth : 0);
    canvas.height = qrCanvas.height + padding * 2;
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(qrCanvas, padding, padding);

    if (lines.length) {
      context.font = `600 ${messageFontSize}px Arial, sans-serif`;
      context.fillStyle = "#1d1533";
      context.textAlign = "center";
      context.textBaseline = "middle";
      const textY = padding + qrCanvas.height / 2;
      lines.forEach((line, index) => {
        const textX =
          padding +
          qrCanvas.width +
          messageGap +
          index * messageLineWidth +
          messageLineWidth / 2;
        context.save();
        context.translate(textX, textY);
        context.rotate(-Math.PI / 2);
        context.fillText(line, 0, 0);
        context.restore();
      });
    }

    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error("Could not create the QR code PNG."));
        }
      }, "image/png");
    });
  }

  async function downloadPng() {
    try {
      const blob = await getQrBlob();
      const downloadUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = downloadUrl;
      link.download = `findora-qr-${tag.id}.png`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
    } catch (error) {
      onError(`Could not download the QR code: ${error.message}`);
    }
  }

  async function shareQr() {
    const shareData = {
      title: "Findora QR tag",
      text: "Scan this QR code to contact the owner.",
    };
    try {
      const blob = await getQrBlob();
      const file = new File([blob], `findora-qr-${tag.id}.png`, {
        type: "image/png",
      });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ ...shareData, files: [file] });
      } else if (navigator.share) {
        await navigator.share({ ...shareData, url });
      } else {
        await navigator.clipboard.writeText(url);
        window.alert("Link copied. Paste it anywhere to share.");
      }
    } catch (error) {
      if (error.name !== "AbortError") {
        onError(`Could not share: ${error.message}`);
      }
    }
  }

  return (
    <article className="tag-card">
      <div className="tag-heading">
        <div>
          <span className="eyebrow">CONTACT QR TAG</span>
          <h3>QR tag</h3>
          <p className="muted">Owner: {tag.ownerName}</p>
        </div>
        <div className="button-row tag-actions">
          <button
            className="button button-secondary"
            onClick={() => setEditing(!editing)}
          >
            {editing ? "Cancel" : "Edit details"}
          </button>
          <button
            className="button button-danger"
            onClick={() => onDelete(tag)}
          >
            Delete tag
          </button>
        </div>
      </div>
      {editing && (
        <form className="tag-form edit-form" onSubmit={saveDetails}>
          <label>
            Your name
            <input
              required
              maxLength={60}
              value={details.ownerName}
              onChange={(event) =>
                setDetails({ ...details, ownerName: event.target.value })
              }
            />
          </label>
          <label>
            Phone number for calls{" "}
            <span className="muted">(with country code)</span>
            <input
              type="tel"
              inputMode="tel"
              required={details.allowCall}
              minLength={7}
              maxLength={20}
              placeholder="923001234567"
              value={details.phone}
              onChange={(event) =>
                setDetails({ ...details, phone: event.target.value })
              }
            />
          </label>
          <label>
            WhatsApp number <span className="muted">(with country code)</span>
            <input
              type="tel"
              inputMode="tel"
              required={details.allowWhatsApp}
              minLength={7}
              maxLength={20}
              placeholder="923001234567"
              value={details.whatsAppPhone}
              onChange={(event) =>
                setDetails({ ...details, whatsAppPhone: event.target.value })
              }
            />
          </label>
          <label>
            Instagram profile link <span className="muted">(optional)</span>
            <input
              type="url"
              maxLength={500}
              placeholder="https://instagram.com/yourprofile"
              value={details.instagramUrl}
              onChange={(event) =>
                setDetails({ ...details, instagramUrl: event.target.value })
              }
            />
          </label>
          <div className="privacy-options">
            <label className="check-label">
              <input
                type="checkbox"
                checked={details.allowCall}
                onChange={(event) =>
                  setDetails({ ...details, allowCall: event.target.checked })
                }
              />{" "}
              Allow finders to call
            </label>
            <label className="check-label">
              <input
                type="checkbox"
                checked={details.allowWhatsApp}
                onChange={(event) =>
                  setDetails({
                    ...details,
                    allowWhatsApp: event.target.checked,
                  })
                }
              />{" "}
              Allow finders to message on WhatsApp
            </label>
            <label className="check-label">
              <input
                type="checkbox"
                checked={details.allowInstagramDM}
                onChange={(event) =>
                  setDetails({
                    ...details,
                    allowInstagramDM: event.target.checked,
                  })
                }
              />{" "}
              Allow finders to message on Instagram
            </label>
          </div>
          <button className="button" disabled={saving}>
            {saving ? "Saving…" : "Save changes"}
          </button>
        </form>
      )}
      <div className="qr-layout">
        <div className="qr-frame">
          <QRCodeSVG
            id={`qr-${tag.id}`}
            value={url}
            size={172}
            marginSize={2}
          />
          <QRCodeCanvas
            id={`qrpng-${tag.id}`}
            value={url}
            size={480}
            style={{ display: "none" }}
          />
        </div>
        <div className="qr-details">
          <h4>Your sticker is ready</h4>
          <p>
            Print a QR sticker, download the PNG, or share it. Scanning the code
            opens the contact page at:
          </p>
          <label className="qr-message-field">
            Message on your QR <span className="muted">(optional)</span>
            <input
              type="text"
              maxLength={60}
              placeholder="Scan to contact me or my family"
              value={qrMessage}
              onChange={(event) => setQrMessage(event.target.value)}
            />
            <span className="small muted">
              Appears on the right side of the QR in downloaded/shared PNGs and
              print or Save as PDF.
            </span>
          </label>
          <a
            className="small link qr-url"
            href={url}
            target="_blank"
            rel="noreferrer"
          >
            {url}
          </a>
          <div className="button-row">
            <button className="button" onClick={printTag}>
              Print QR code
            </button>
            <button className="button button-secondary" onClick={downloadPng}>
              Download PNG
            </button>
            <button className="button button-secondary" onClick={shareQr}>
              Share
            </button>
          </div>
        </div>
      </div>
      <div className="inbox">
        <h4>
          Finder messages <span className="count">{messages.length}</span>
        </h4>
        {messageError && <p className="notice notice-error">{messageError}</p>}
        {!messageError && messages.length === 0 && (
          <p className="muted">
            No messages yet. Finder messages will appear here.
          </p>
        )}
        {messages.map((message) => (
          <div
            className={`message ${message.handled ? "message-handled" : ""}`}
            key={message.id}
          >
            <div className="message-top">
              <strong>{message.name || "Finder"}</strong>
              <span className="message-status">
                {message.handled ? "Handled" : "New message"}
              </span>
            </div>
            <p>{message.text}</p>
            {message.contact && (
              <p className="small">
                Finder's contact:{" "}
                <a
                  href={
                    message.contact.includes("@")
                      ? `mailto:${message.contact}`
                      : `tel:${message.contact}`
                  }
                >
                  {message.contact}
                </a>
              </p>
            )}
            {!message.handled && (
              <button
                className="button button-secondary button-small"
                onClick={() => markHandled(message.id)}
              >
                Mark as handled
              </button>
            )}
          </div>
        ))}
      </div>
    </article>
  );
}

export default function Dashboard() {
  // The dashboard signs users in, creates contact tags, and keeps their collection current.
  const [user, setUser] = useState(undefined);
  const [tags, setTags] = useState([]);
  const [loadingTags, setLoadingTags] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [tagSearch, setTagSearch] = useState("");
  const [activeTagId, setActiveTagId] = useState("");
  const [form, setForm] = useState({
    ownerName: "",
    phone: "",
    whatsAppPhone: "",
    instagramUrl: "",
    allowCall: false,
    allowWhatsApp: false,
    allowInstagramDM: false,
  });

  useEffect(
    () =>
      onAuthStateChanged(auth, setUser, (authError) =>
        setError(authError.message),
      ),
    [],
  );
  useEffect(() => {
    if (!user) {
      setTags([]);
      return undefined;
    }
    setLoadingTags(true);
    const tagQuery = query(
      collection(db, "tags"),
      where("ownerId", "==", user.uid),
    );
    return onSnapshot(
      tagQuery,
      (snapshot) => {
        setTags(snapshot.docs.map((item) => ({ id: item.id, ...item.data() })));
        setLoadingTags(false);
        setError("");
      },
      (snapshotError) => {
        setError(`Could not load your tags: ${snapshotError.message}`);
        setLoadingTags(false);
      },
    );
  }, [user]);

  async function createTag(event) {
    event.preventDefault();
    setError("");
    const phone = form.phone.replace(/\D/g, "");
    const whatsAppPhone = form.whatsAppPhone.replace(/\D/g, "");
    if (form.allowCall && !/^\d{7,15}$/.test(phone)) {
      setError("Enter a valid phone number with country code to enable calls.");
      return;
    }
    if (form.allowWhatsApp && !/^\d{7,15}$/.test(whatsAppPhone)) {
      setError("Enter a valid WhatsApp number with country code.");
      return;
    }
    if (
      form.instagramUrl &&
      !/^https?:\/\/(www\.)?instagram\.com\/.+/i.test(form.instagramUrl)
    ) {
      setError(
        "Enter a valid Instagram profile link starting with https://instagram.com/.",
      );
      return;
    }
    if (form.allowInstagramDM && !form.instagramUrl.trim()) {
      setError("Add your Instagram profile link to enable Instagram messages.");
      return;
    }
    setBusy(true);
    try {
      await addDoc(collection(db, "tags"), {
        ownerId: user.uid,
        ownerName: form.ownerName.trim(),
        publicPhone: form.allowCall ? phone : "",
        whatsAppPhone: form.allowWhatsApp ? whatsAppPhone : "",
        instagramUrl: form.instagramUrl.trim(),
        allowCall: form.allowCall,
        allowWhatsApp: form.allowWhatsApp,
        allowInstagramDM: form.allowInstagramDM,
        createdAt: serverTimestamp(),
      });
      setForm({
        ...form,
        ownerName: "",
        phone: "",
        whatsAppPhone: "",
        instagramUrl: "",
        allowInstagramDM: false,
      });
    } catch (createError) {
      setError(`Could not create the tag: ${createError.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function deleteTag(tag) {
    if (!window.confirm("Delete this QR tag and all of its finder messages?"))
      return;
    setError("");
    setBusy(true);
    try {
      const reportSnapshot = await getDocs(
        collection(db, "tags", tag.id, "messages"),
      );
      const reports = reportSnapshot.docs;
      for (let index = 0; index < reports.length; index += 500) {
        const batch = writeBatch(db);
        reports
          .slice(index, index + 500)
          .forEach((report) => batch.delete(report.ref));
        await batch.commit();
      }
      await deleteDoc(doc(db, "tags", tag.id));
    } catch (deleteError) {
      setError(`Could not delete the tag: ${deleteError.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function updateTag(tag, details) {
    setError("");
    try {
      await updateDoc(doc(db, "tags", tag.id), details);
      return true;
    } catch (updateError) {
      setError(`Could not update the tag: ${updateError.message}`);
      return false;
    }
  }

  async function login() {
    setError("");
    try {
      await signInWithPopup(auth, provider);
    } catch (loginError) {
      setError(`Could not sign in: ${loginError.message}`);
    }
  }

  async function logout() {
    setError("");
    try {
      await signOut(auth);
    } catch (logoutError) {
      setError(`Could not sign out: ${logoutError.message}`);
    }
  }

  const sortedTags = [...tags].sort((firstTag, secondTag) => {
    const getCreatedTime = (tag) => {
      if (tag.createdAt?.toMillis) return tag.createdAt.toMillis();
      if (tag.createdAt?.toDate) return tag.createdAt.toDate().getTime();
      if (tag.createdAt?.seconds) return tag.createdAt.seconds * 1000;
      if (tag.createdAt instanceof Date) return tag.createdAt.getTime();
      return 0;
    };

    return getCreatedTime(secondTag) - getCreatedTime(firstTag);
  });
  const filteredTags = sortedTags.filter((tag) =>
    (tag.ownerName || "")
      .toLocaleLowerCase()
      .includes(tagSearch.trim().toLocaleLowerCase()),
  );

  if (user === undefined)
    return (
      <main className="page">
        <p>Loading your account…</p>
      </main>
    );
  if (!user)
    return (
      <main className="page landing-page">
        <header className="landing-nav">
          <a className="brand" href="/">
            ⌕ <span>Findora</span>
          </a>
          <button className="button button-secondary" onClick={login}>
            Sign in
          </button>
        </header>
        <section className="hero">
          <div className="hero-content">
            <p className="eyebrow">A LITTLE LABEL. A BIG RELIEF.</p>
            <h1>
              Lost something?
              <br />
              <span>Get it back.</span>
            </h1>
            <p className="hero-copy">
              Give your everyday essentials a better chance of finding their way
              home. Add a QR tag, stick it on, and let good people help.
            </p>
            <button className="button button-large" onClick={login}>
              Get started with Google <span aria-hidden="true">→</span>
            </button>
            <p className="small muted">
              Free to set up · Your phone stays private unless you choose
              otherwise
            </p>
          </div>
          <div className="hero-visual" aria-hidden="true">
            <div className="visual-orbit orbit-one"></div>
            <div className="visual-orbit orbit-two"></div>
            <div className="sticker-card">
              <div className="sticker-top">
                <span className="sticker-mark">⌕</span>
                <span>IF FOUND, SCAN ME</span>
              </div>
              <div className="sticker-code">
                <i></i>
                <i></i>
                <i></i>
                <i></i>
                <i></i>
                <i></i>
                <i></i>
                <i></i>
                <i></i>
                <i></i>
                <i></i>
                <i></i>
                <i></i>
                <i></i>
                <i></i>
                <i></i>
              </div>
              <div className="sticker-bottom">
                <strong>Good things find their way back.</strong>
                <span>SCAN TO CONTACT THE OWNER</span>
              </div>
            </div>
            <div className="float-note">
              <span className="float-check">✓</span>
              <span>
                <strong>Found!</strong>
                <small>Owner notified</small>
              </span>
            </div>
          </div>
          {error && <p className="notice notice-error">{error}</p>}
        </section>
        <section className="steps">
          <p className="eyebrow">THREE SIMPLE STEPS</p>
          <h2>Peace of mind, made simple.</h2>
          <div className="step-grid">
            <div>
              <span>01</span>
              <h3>Create your contact tag</h3>
              <p>Add your name and the contact links you want to share.</p>
            </div>
            <div>
              <span>02</span>
              <h3>Share your QR code</h3>
              <p>Print the QR code or share its unique link with others.</p>
            </div>
            <div>
              <span>03</span>
              <h3>Stay connected</h3>
              <p>
                Anyone who scans the code can contact you or send you a message.
              </p>
            </div>
          </div>
        </section>
        <footer className="footer">
          Findora <span>·</span> Helping your things find their way home.
        </footer>
      </main>
    );

  return (
    <main className="page dashboard">
      <header className="topbar">
        <a className="brand" href="/">
          ⌕ <span>Findora</span>
        </a>
        <div className="account">
          <span className="muted">{user.displayName || user.email}</span>
          <button className="button button-secondary" onClick={logout}>
            Sign out
          </button>
        </div>
      </header>
      <section className="welcome">
        <p className="eyebrow">YOUR PERSONAL DASHBOARD</p>
        <h1>
          Keep your things
          <br />
          <span>connected to you.</span>
        </h1>
        <p>
          Create a contact tag, add your preferred contact details, and share
          its QR code or link.
        </p>
      </section>
      {error && <p className="notice notice-error">{error}</p>}
      <section className="form-section">
        <div className="section-title">
          <div>
            <p className="eyebrow">GET STARTED</p>
            <h2>Create a contact tag</h2>
          </div>
        </div>
        <form className="tag-form" onSubmit={createTag}>
          <label>
            Your name
            <input
              required
              maxLength={60}
              placeholder="Shown to the person who finds it"
              value={form.ownerName}
              onChange={(event) =>
                setForm({ ...form, ownerName: event.target.value })
              }
            />
          </label>
          <label>
            Phone number for calls{" "}
            <span className="muted">(with country code)</span>
            <input
              type="tel"
              inputMode="tel"
              required={form.allowCall}
              minLength={7}
              maxLength={20}
              placeholder="923001234567"
              value={form.phone}
              onChange={(event) =>
                setForm({ ...form, phone: event.target.value })
              }
            />
          </label>
          <label>
            WhatsApp number <span className="muted">(with country code)</span>
            <input
              type="tel"
              inputMode="tel"
              required={form.allowWhatsApp}
              minLength={7}
              maxLength={20}
              placeholder="923001234567"
              value={form.whatsAppPhone}
              onChange={(event) =>
                setForm({ ...form, whatsAppPhone: event.target.value })
              }
            />
          </label>
          <label>
            Instagram profile link <span className="muted">(optional)</span>
            <input
              type="url"
              maxLength={500}
              placeholder="https://instagram.com/yourprofile"
              value={form.instagramUrl}
              onChange={(event) =>
                setForm({ ...form, instagramUrl: event.target.value })
              }
            />
          </label>
          <div className="privacy-options">
            <p className="small">
              Your phone and WhatsApp number are only shared when you enable
              their contact options. Instagram is shared when a link is
              provided.
            </p>
            <label className="check-label">
              <input
                type="checkbox"
                checked={form.allowCall}
                onChange={(event) =>
                  setForm({ ...form, allowCall: event.target.checked })
                }
              />{" "}
              Allow phone calls
            </label>
            <label className="check-label">
              <input
                type="checkbox"
                checked={form.allowWhatsApp}
                onChange={(event) =>
                  setForm({ ...form, allowWhatsApp: event.target.checked })
                }
              />{" "}
              Allow WhatsApp messages
            </label>
            <label className="check-label">
              <input
                type="checkbox"
                checked={form.allowInstagramDM}
                onChange={(event) =>
                  setForm({ ...form, allowInstagramDM: event.target.checked })
                }
              />{" "}
              Allow Instagram messages
            </label>
          </div>
          <button className="button button-large" disabled={busy}>
            {busy ? "Creating your tag…" : "Create QR tag"}{" "}
            <span aria-hidden="true">→</span>
          </button>
        </form>
      </section>
      <section className="tags-section">
        <div className="section-title">
          <div>
            <p className="eyebrow">SAVED CONTACTS</p>
            <h2>
              Search your QR tags <span className="count">{tags.length}</span>
            </h2>
          </div>
        </div>
        <label className="tag-search">
          Search by name
          <input
            type="search"
            value={tagSearch}
            onChange={(event) => setTagSearch(event.target.value)}
            placeholder="Type a saved contact's name"
          />
        </label>
        {loadingTags && <p className="muted">Loading your tags…</p>}
        {!loadingTags && tags.length === 0 && (
          <div className="empty-state">
            <span>⌕</span>
            <h3>Your collection starts here</h3>
            <p>Create your first QR tag above. It only takes a moment.</p>
          </div>
        )}
        {!loadingTags && tags.length > 0 && filteredTags.length === 0 && (
          <p className="muted">No saved contact matches that name.</p>
        )}
        {filteredTags.length > 0 && (
          <div className="saved-table-wrap">
            <table className="saved-table">
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Phone</th>
                  <th scope="col">WhatsApp</th>
                  <th scope="col">Instagram</th>
                  <th scope="col">Calls</th>
                  <th scope="col">WhatsApp messages</th>
                  <th scope="col">Instagram DMs</th>
                  <th scope="col">Saved</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredTags.map((tag) => (
                  <tr key={tag.id}>
                    <td data-label="Name">{tag.ownerName}</td>
                    <td data-label="Phone">{tag.publicPhone || "—"}</td>
                    <td data-label="WhatsApp">{tag.whatsAppPhone || "—"}</td>
                    <td data-label="Instagram">
                      {tag.instagramUrl ? (
                        <a
                          href={tag.instagramUrl}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Profile
                        </a>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td data-label="Calls">
                      {tag.allowCall ? "Allowed" : "Off"}
                    </td>
                    <td data-label="WhatsApp messages">
                      {tag.allowWhatsApp ? "Allowed" : "Off"}
                    </td>
                    <td data-label="Instagram DMs">
                      {tag.allowInstagramDM ? "Allowed" : "Off"}
                    </td>
                    <td data-label="Saved">
                      {tag.createdAt?.toDate
                        ? tag.createdAt.toDate().toLocaleDateString()
                        : "—"}
                    </td>
                    <td data-label="Actions">
                      <button
                        className="button button-secondary button-small"
                        aria-expanded={activeTagId === tag.id}
                        onClick={() =>
                          setActiveTagId(activeTagId === tag.id ? "" : tag.id)
                        }
                      >
                        {activeTagId === tag.id ? "Close" : "Edit / Delete QR"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {filteredTags
          .filter((tag) => tag.id === activeTagId)
          .map((tag) => (
            <TagCard
              key={tag.id}
              tag={tag}
              onDelete={deleteTag}
              onUpdate={updateTag}
              onError={setError}
              busy={busy}
            />
          ))}
      </section>
      <footer className="footer">
        Findora <span>·</span> Helping your things find their way home.
      </footer>
    </main>
  );
}
