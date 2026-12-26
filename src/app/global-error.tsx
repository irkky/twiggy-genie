"use client";
import Recovery from "./error";
export default function GlobalError({ retry }: { retry: () => void }) {
  return (
    <html lang="en">
      <body>
        <Recovery retry={retry} />
      </body>
    </html>
  );
}
