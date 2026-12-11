# Copias de seguridad

Todos los datos de la simulación están en la base de datos de Supabase. La aplicación en Vercel no guarda nada: si se perdiera, se vuelve a desplegar desde GitHub.

## Qué hace Supabase

Depende del plan del proyecto. Compruébalo en **Database > Backups** del panel de Supabase.

| Plan | Copias automáticas |
| --- | --- |
| Free | Ninguna. Supabase recomienda exportar los datos con regularidad |
| Pro | Diarias, de los últimos 7 días |
| Team | Diarias, de los últimos 14 días |
| Enterprise | Diarias, de hasta 30 días |

Restaurar una copia sustituye la base de datos y deja el proyecto sin servicio mientras dura. Se pierde lo hecho después de esa copia. Al borrar un proyecto se borran también sus copias.

Fuente: [Database Backups, documentación de Supabase](https://supabase.com/docs/guides/platform/backups), consultada el 06/11/2026.

## Copia automática semanal

El flujo `.github/workflows/copia-seguridad.yml` de GitHub Actions hace una copia de la base de producción cada lunes a las 02:30 UTC (03:30 en Madrid en invierno), y también cuando se lanza a mano desde **Actions > Copia de seguridad > Run workflow**.

- Copia los esquemas `public` (todos los datos de la app) y `auth` (usuarios de Supabase, con las contraseñas ya cifradas por Supabase) con `pg_dump` 17, la versión de la base.
- Comprueba que la copia se puede leer y que tiene la tabla de asientos antes de darla por buena.
- La cifra con `gpg` (AES-256) y la guarda como artefacto de la ejecución durante 30 días, con su huella SHA-256.

**El repositorio es público**: cualquiera con cuenta de GitHub puede descargar los artefactos. Por eso la copia va cifrada, y es tan segura como la frase de paso. Usa una larga (cinco palabras o más) que no uses en ningún otro sitio, y guárdala fuera de GitHub. Si el repositorio pasa a privado, los artefactos solo los ve quien tenga acceso.

### Activarla

Hacen falta dos secretos en **Settings > Secrets and variables > Actions > New repository secret**. Sin ellos, el flujo termina en verde con un aviso y no copia nada.

| Secreto | Qué poner |
| --- | --- |
| `PROD_DATABASE_URL` | La cadena de conexión **Session pooler** de **Connect** en el panel de Supabase (`postgresql://postgres.REF:CONTRASEÑA@aws-0-eu-west-3.pooler.supabase.com:5432/postgres`). La directa (`db.REF.supabase.co`) no sirve: solo funciona por IPv6 y GitHub no lo tiene |
| `BACKUP_PASSPHRASE` | La frase de paso para cifrar |

Después, lánzalo a mano una vez para comprobar que funciona.

GitHub desactiva los flujos programados de un repositorio público tras 60 días sin actividad. Si eso pasa, sale un aviso en **Actions** y se reactiva con un botón.

### Restaurar

```bash
gpg --decrypt circuito-gad-AAAAMMDD-HHMM.dump.gpg > copia.dump
pg_restore --list copia.dump | less            # ver qué contiene
pg_restore --dbname "CADENA_DE_CONEXION" --data-only --schema=public --disable-triggers copia.dump
```

Lo más seguro es restaurar en un proyecto de Supabase nuevo, con las migraciones del repositorio ya aplicadas, y comprobarlo allí antes de tocar producción. Restaurar `auth` en un proyecto de Supabase puede chocar con sus propias tablas: hazlo solo si hace falta recuperar los usuarios.

## Qué hacer con el plan Free (copia a mano)

Exporta una copia una vez por semana y antes de cada entrega importante. Necesitas la [CLI de Supabase](https://supabase.com/docs/reference/cli/supabase-db-dump) y la cadena de conexión que aparece en **Connect** en el panel del proyecto.

```bash
supabase db dump --db-url "CADENA_DE_CONEXION" -f esquema.sql
```

```bash
supabase db dump --db-url "CADENA_DE_CONEXION" --data-only -f datos.sql
```

Guarda los dos ficheros fuera del proyecto, por ejemplo en una carpeta privada de tu unidad. Contienen datos de los alumnos, así que no los compartas ni los subas a GitHub.

La cadena de conexión incluye la contraseña de la base de datos: no la pegues en ningún documento.

## Copia rápida sin instalar nada

En **Archivo**, como profesora, puedes descargar el libro de documentos, el extracto bancario y las fichas de almacén de cada empresa en Excel. Sirve para conservar el trabajo de los grupos, pero no para restaurar la aplicación.

## Antes de aplicar una migración

Las migraciones de `supabase/migrations` cambian la base de datos real, y las versiones de prueba de Vercel también usan esa misma base de datos. Antes de aplicar una que cambie datos, haz una copia.
