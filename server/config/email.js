import nodemailer from 'nodemailer';

export const createTransporter = () => {
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.ethereal.email',
    port: process.env.SMTP_PORT ? parseInt(process.env.SMTP_PORT, 10) : 587,
    secure: process.env.SMTP_SECURE === 'true',
    auth: {
      user: process.env.SMTP_USER || '',
      pass: process.env.SMTP_PASS || '',
    },
  });
  return transporter;
};

export const sendEmail = async ({ to, subject, html, text }) => {
  const transporter = createTransporter();
  try {
    const info = await transporter.sendMail({
      from: process.env.SMTP_FROM || '"SapphireIQ Stays" <noreply@sapphireiqstays.com>',
      to,
      subject,
      html,
      text,
    });
    console.log('Email sent: %s', info.messageId);
    return info;
  } catch (error) {
    console.error('Email send error:', error.message);
    throw error;
  }
};