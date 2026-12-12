import Link from "next/link";

export default function Home() {
  return (
    <main className="home">
      <h1>Acquari pubblici viventi</h1>
      <p>Il tuo pesce, in un piccolo mondo vivo da condividere.</p>
      <p>
        <Link className="cta" href="/aquariums/demo">
          Esplora gli acquari
        </Link>
      </p>
      <p className="badge">Prototipo M1 · simulazione locale provvisoria</p>
    </main>
  );
}
