import './globals.css';
import { ThemeProvider } from '../components/ThemeProvider';
import ToastProvider from '../components/ToastProvider';

export const metadata = {
  title: 'Enterprise Employee Portal',
  description: 'Enterprise HRMS Employee & Admin Portal built with Next.js, Prisma, and MongoDB',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <ThemeProvider>
          <ToastProvider />
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
