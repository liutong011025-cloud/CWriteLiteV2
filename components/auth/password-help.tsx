"use client"

import { useState } from "react"

const supportEmail = "liut@eduhk.hk"
const subject = "CWriteLite password help"
const style = "font-bold text-white underline underline-offset-4"

export default function PasswordHelp({ username }: { username: string }) {
  const [showInstructions, setShowInstructions] = useState(false)
  const [copyStatus, setCopyStatus] = useState("")
  const student = username.replace(/[\x00-\x1F\x7F]/g, " ").trim().slice(0, 40)
  const body = [
    "Hello,",
    "",
    "I forgot my CWriteLite password. Could you help me recover my account?",
    "",
    `CWriteLite username (if known): ${student}`,
    "Email used to register (if different from this address): ",
    "",
    "Thank you!",
  ].join("\r\n")
  const mailto = `mailto:${supportEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`

  async function copyRequest() {
    try {
      await navigator.clipboard.writeText(`To: ${supportEmail}\nSubject: ${subject}\n\n${body}`)
      setCopyStatus("Draft copied.")
    } catch {
      setCopyStatus("Copy isn’t available here. You can write to the address above from your webmail.")
    }
  }

  return <div className="text-center text-sm text-white">
    <a className={style} href={mailto} onClick={() => setShowInstructions(true)}>Forgot password?</a>
    {showInstructions && <div className="mt-3 space-y-2 rounded-xl border border-white/40 bg-black/25 p-3 text-left">
      <p>Add your account details if you know them, then press <strong>Send</strong> in your email app. Please don’t include a password.</p>
      <p>No email app opened? In your webmail, send the request to <span className="break-all font-bold">{supportEmail}</span>.</p>
      <button type="button" className={style} onClick={() => void copyRequest()}>Copy email draft</button>
      {copyStatus && <p role="status">{copyStatus}</p>}
    </div>}
  </div>
}
