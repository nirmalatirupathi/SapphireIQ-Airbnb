import { asyncHandler } from '../middleware/errorHandler.js';
import { sendEmail } from '../config/email.js';

const contact = asyncHandler(async (req, res) => {
  const { name, email, subject, message } = req.body;

  if (!name || !email || !subject || !message) {
    return res.status(400).json({ message: 'Please enter all fields' });
  }

  try {
    await sendEmail({
      to: process.env.SMTP_FROM || 'hello@sapphireiqstays.com',
      subject: `[Contact] ${subject}`,
      text: `From: ${name} <${email}>\n\n${message}`,
      html: `<p><strong>From:</strong> ${name} &lt;${email}&gt;</p><p>${message}</p>`,
    });
  } catch (err) {
    console.error('Contact email error:', err.message);
    // Don't fail the request if email fails - just log it
  }

  res.json({ message: 'Message sent successfully' });
});

export { contact };