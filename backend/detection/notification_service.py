"""
Email notification service for poaching alerts.

Uses Gmail SMTP (TLS on port 587). Requires an App Password — NOT a regular
Gmail password. Generate one at:
  https://myaccount.google.com/apppasswords

Environment variables (set in .env):
  SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, ALERT_RECIPIENTS
"""

import logging
import smtplib
from email import encoders
from email.mime.base import MIMEBase
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from typing import Optional

from config import settings

logger = logging.getLogger(__name__)

ALERT_SUBJECT = "🚨 Poacher Detected Alert"


def _build_html(alert: dict) -> str:
    """Build a rich HTML email body for a poaching alert."""
    objects = ", ".join(alert.get("detectedObjects", [])) or "Unknown objects"
    confidence = alert.get("confidence", 0)
    location = alert.get("location", {})
    loc_name = location.get("name", "Unknown")
    lat = location.get("lat", "N/A")
    lon = location.get("lon", "N/A")
    timestamp = alert.get("timestamp", "N/A")
    alert_id = alert.get("id", "N/A")

    # Format timestamp nicely if it's an ISO string
    try:
        from datetime import datetime, timezone
        dt = datetime.fromisoformat(timestamp.replace("Z", "+00:00"))
        # Convert to IST (UTC+5:30)
        from datetime import timedelta
        ist = dt + timedelta(hours=5, minutes=30)
        display_time = ist.strftime("%d %b %Y, %I:%M:%S %p IST")
    except Exception:
        display_time = timestamp

    return f"""\
<html>
<body style="font-family: Arial, sans-serif; background: #f5f5f5; margin: 0; padding: 24px;">
  <div style="max-width: 580px; margin: auto; background: #ffffff; border-radius: 12px;
              border-top: 5px solid #e53e3e; padding: 32px;
              box-shadow: 0 4px 16px rgba(0,0,0,0.10);">

    <!-- Header -->
    <div style="text-align: center; margin-bottom: 24px;">
      <div style="font-size: 48px; line-height: 1;">🚨</div>
      <h1 style="color: #e53e3e; margin: 8px 0 4px; font-size: 22px; letter-spacing: -0.5px;">
        Poacher Detected Alert
      </h1>
      <p style="color: #666; margin: 0; font-size: 13px;">
        WildEye Wildlife Monitoring System
      </p>
    </div>

    <!-- Alert Banner -->
    <div style="background: #fff5f5; border: 1px solid #fed7d7; border-radius: 8px;
                padding: 14px 18px; margin-bottom: 24px; text-align: center;">
      <span style="color: #c53030; font-weight: bold; font-size: 15px;">
        ⚠️ Suspicious activity detected — immediate attention required
      </span>
    </div>

    <!-- Details Table -->
    <table style="width: 100%; border-collapse: collapse; margin: 0 0 24px;">
      <tbody>
        <tr style="border-bottom: 1px solid #f0f0f0;">
          <td style="padding: 12px 0; color: #888; font-size: 13px; width: 38%;">🕐 Detection Time</td>
          <td style="padding: 12px 0; font-weight: 600; font-size: 14px; color: #1a1a1a;">{display_time}</td>
        </tr>
        <tr style="border-bottom: 1px solid #f0f0f0;">
          <td style="padding: 12px 0; color: #888; font-size: 13px;">📍 Location</td>
          <td style="padding: 12px 0; font-weight: 600; font-size: 14px; color: #1a1a1a;">{loc_name}</td>
        </tr>
        <tr style="border-bottom: 1px solid #f0f0f0;">
          <td style="padding: 12px 0; color: #888; font-size: 13px;">🌐 Coordinates</td>
          <td style="padding: 12px 0; font-size: 14px; color: #555;">
            {lat}, {lon}
          </td>
        </tr>
        <tr style="border-bottom: 1px solid #f0f0f0;">
          <td style="padding: 12px 0; color: #888; font-size: 13px;">🎯 Detected Objects</td>
          <td style="padding: 12px 0; font-weight: 600; font-size: 14px; color: #e53e3e;">{objects}</td>
        </tr>
        <tr style="border-bottom: 1px solid #f0f0f0;">
          <td style="padding: 12px 0; color: #888; font-size: 13px;">📊 Confidence</td>
          <td style="padding: 12px 0; font-size: 14px;">
            <span style="background: #fed7d7; color: #c53030; font-weight: 700;
                         padding: 3px 10px; border-radius: 20px; font-size: 13px;">
              {confidence:.1f}%
            </span>
          </td>
        </tr>
        <tr>
          <td style="padding: 12px 0; color: #888; font-size: 13px;">🔖 Alert ID</td>
          <td style="padding: 12px 0; font-size: 13px; color: #999; font-family: monospace;">{alert_id}</td>
        </tr>
      </tbody>
    </table>

    <!-- Image note (if attached) -->
    <div style="background: #f7f7f7; border-radius: 8px; padding: 12px 16px;
                margin-bottom: 24px; font-size: 13px; color: #666;">
      📎 Captured surveillance image is attached to this email (if available).
    </div>

    <!-- Footer -->
    <hr style="border: none; border-top: 1px solid #eee; margin: 0 0 16px;">
    <p style="color: #aaa; font-size: 11px; text-align: center; margin: 0;">
      This is an automated alert from the WildEye Wildlife Monitoring System.<br>
      Do not reply to this email.
    </p>
  </div>
</body>
</html>"""


def send_poaching_alert_email(
    alert: dict,
    image_bytes: Optional[bytes] = None,
    image_filename: str = "captured_image.jpg",
) -> bool:
    """
    Send an email notification for a poaching alert.

    Args:
        alert:          Dict with keys id, detectedObjects, confidence, location, timestamp.
        image_bytes:    Raw bytes of the captured image to attach (optional).
        image_filename: Filename for the attachment (default: captured_image.jpg).

    Returns:
        True if email was sent, False if skipped or failed.
    """
    smtp_user = settings.SMTP_USER
    smtp_password = settings.SMTP_PASSWORD
    recipients_raw = settings.ALERT_RECIPIENTS

    if not smtp_user or not smtp_password:
        logger.warning(
            "Email notification skipped — SMTP_USER or SMTP_PASSWORD not set in .env. "
            "Generate a Gmail App Password at https://myaccount.google.com/apppasswords"
        )
        return False

    if smtp_user == "your-sender-email@gmail.com" or smtp_password == "your-gmail-app-password":
        logger.warning(
            "Email notification skipped — placeholder credentials still in .env. "
            "Set SMTP_USER to your Gmail address and SMTP_PASSWORD to a Gmail App Password."
        )
        return False

    recipients = [r.strip() for r in recipients_raw.split(",") if r.strip()]
    if not recipients:
        logger.warning("Email notification skipped — ALERT_RECIPIENTS is empty.")
        return False

    # Build multipart message (mixed = allows attachments)
    msg = MIMEMultipart("mixed")
    msg["From"] = smtp_user
    msg["To"] = ", ".join(recipients)
    msg["Subject"] = ALERT_SUBJECT

    # ── Alternative part: plain text + HTML ───────────────────────────────────
    alt_part = MIMEMultipart("alternative")

    objects = ", ".join(alert.get("detectedObjects", [])) or "Unknown"
    confidence = alert.get("confidence", 0)
    location = alert.get("location", {})

    # Format timestamp
    timestamp_raw = alert.get("timestamp", "N/A")
    try:
        from datetime import datetime, timedelta
        dt = datetime.fromisoformat(timestamp_raw.replace("Z", "+00:00"))
        ist = dt + timedelta(hours=5, minutes=30)
        display_time = ist.strftime("%d %b %Y, %I:%M:%S %p IST")
    except Exception:
        display_time = timestamp_raw

    plain = (
        f"🚨 POACHER DETECTED ALERT\n"
        f"{'=' * 40}\n\n"
        f"Detection Time : {display_time}\n"
        f"Location       : {location.get('name', 'Unknown')}\n"
        f"Coordinates    : {location.get('lat', 'N/A')}, {location.get('lon', 'N/A')}\n"
        f"Detected       : {objects}\n"
        f"Confidence     : {confidence:.1f}%\n"
        f"Alert ID       : {alert.get('id', 'N/A')}\n\n"
        f"{'=' * 40}\n"
        f"Immediate attention required.\n"
        f"Please check the WildEye dashboard for details.\n\n"
        f"This is an automated alert from the WildEye Wildlife Monitoring System."
    )
    alt_part.attach(MIMEText(plain, "plain"))
    alt_part.attach(MIMEText(_build_html(alert), "html"))
    msg.attach(alt_part)

    # ── Image attachment ───────────────────────────────────────────────────────
    if image_bytes:
        try:
            # Detect MIME type from magic bytes (individual byte checks to avoid type issues)
            b0 = image_bytes[0] if len(image_bytes) > 0 else 0
            b1 = image_bytes[1] if len(image_bytes) > 1 else 0
            b2 = image_bytes[2] if len(image_bytes) > 2 else 0
            if b0 == 0xFF and b1 == 0xD8 and b2 == 0xFF:
                mime_subtype = "jpeg"
            elif b0 == 0x89 and b1 == 0x50 and b2 == 0x4E:  # \x89PN (start of PNG)
                mime_subtype = "png"
            elif b0 == 0x47 and b1 == 0x49 and b2 == 0x46:  # GIF
                mime_subtype = "gif"
            else:
                mime_subtype = "jpeg"  # default fallback

            img_part = MIMEBase("image", mime_subtype)
            img_part.set_payload(image_bytes)
            encoders.encode_base64(img_part)
            img_part.add_header(
                "Content-Disposition",
                "attachment",
                filename=image_filename,
            )
            msg.attach(img_part)
            logger.info("Image attached: %s (%d bytes)", image_filename, len(image_bytes))
        except Exception as exc:
            logger.warning("Could not attach image to email: %s", exc)

    # ── Send via Gmail SMTP ────────────────────────────────────────────────────
    try:
        with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=15) as server:
            server.ehlo()
            server.starttls()
            server.ehlo()
            server.login(smtp_user, smtp_password)
            server.sendmail(smtp_user, recipients, msg.as_string())

        logger.info(
            "✅ Poaching alert email sent → %s  (alert=%s, objects=%s, image_attached=%s)",
            recipients,
            alert.get("id"),
            objects,
            bool(image_bytes),
        )
        return True

    except smtplib.SMTPAuthenticationError:
        logger.error(
            "SMTP authentication failed. Make sure SMTP_USER is your Gmail address and "
            "SMTP_PASSWORD is a Gmail App Password (16-char, no spaces). "
            "Generate one at: https://myaccount.google.com/apppasswords"
        )
        return False
    except Exception as exc:
        logger.error("Failed to send poaching alert email: %s", exc)
        return False
