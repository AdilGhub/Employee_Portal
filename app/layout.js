import './globals.css';
import ToastProvider from '../components/ToastProvider';

export const metadata = {
  title: 'Employee Portal',
  description: 'Employee Login, Registration with Email OTP, Prisma, and MongoDB',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <ToastProvider />
        {children}
      </body>
    </html>
  );
}
