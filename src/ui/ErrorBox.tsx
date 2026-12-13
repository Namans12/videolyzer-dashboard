export function ErrorBox({ message, details }: { message: string; details?: string | null }) {
  return (
    <div className="error-box" role="alert">
      <p>{message}</p>
      {details ? (
        <details>
          <summary>Details</summary>
          <pre>{details}</pre>
        </details>
      ) : null}
    </div>
  );
}
