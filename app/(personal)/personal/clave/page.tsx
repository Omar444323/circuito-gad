import { cambiarClave } from "@/app/acciones";
import { Form } from "@/components/Form";
import { sesionPersonal } from "@/lib/sesion";

export default async function MiClave() {
  const yo = await sesionPersonal();
  return (
    <>
      <div className="head"><h1>Mi contraseña</h1><p>Es la de tu usuario <span className="mono">{yo.usuario}</span>. No la compartas: con ella se gasta tu dinero.</p></div>
      <section className="card" style={{ maxWidth: 480 }}><Form action={cambiarClave} boton="Cambiar contraseña"><label>Contraseña nueva (mínimo 8 caracteres)<input className="in" name="nueva" type="password" autoComplete="new-password" minLength={8} required /></label></Form></section>
    </>
  );
}
