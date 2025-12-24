import Header from "../components/Header";
import TriageConsole from "../components/TriageConsole";

export default function Page() {
  return (
    <>
      <Header />
      <main className="container">
        <TriageConsole />
        <p className="small" style={{ marginTop: 18 }}>
          Tip: Set OPENAI_API_KEY in your Vercel environment variables to enable model-powered answers.
        </p>
      </main>
    </>
  );
}
