import "./theme.css";
import "./polish.css";
import "./training.css";
export const metadata = {
  title: "2WinChess | Chess training",
  description: "Review games and practice tactics and openings.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
