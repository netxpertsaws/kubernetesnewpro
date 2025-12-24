export const runtime = "nodejs";

export async function GET() {
  return Response.json({
    ok: true,
    provider: process.env.OPENAI_API_KEY ? "openai" : "heuristic",
    time: new Date().toISOString()
  });
}
