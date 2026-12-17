# intercambio-deseos

Lista de deseos navideña para el intercambio de la familia. HTML, CSS y JavaScript sin librerías, publicada en GitHub Pages, con los datos en Supabase.

## Archivos

| Archivo | Para qué sirve |
|---|---|
| `index.html` | Estructura de la página, marco navideño y reglas de seguridad del navegador |
| `css/estilos.css` | Colores, paneles de vidrio y diseño para celular, tablet y computadora |
| `js/interfaz.js` | Pantallas: portada, crear avatar, ver y editar deseos, y reducción de fotos |
| `js/datos.js` | Acceso a datos: llama a las funciones de Supabase |
| `config.js` | Dirección y clave pública de tu proyecto de Supabase |
| `supabase/schema.sql` | Tablas, seguridad y funciones (instalación nueva) |
| `supabase/actualizacion.sql` | Pasa la primera versión a varias fotos y links, sin perder datos |
| `supabase/actualizacion-un-deseo.sql` | Permite guardar la lista con 1 deseo, sin perder datos |
| `assets/` | Dibujos originales: pino, moño, osito, farol, regalo, iconos de los pasos y avatares |

## Configurar Supabase

1. Entra a <https://supabase.com>, crea una cuenta y pulsa **New project**. Elige un nombre, una contraseña para la base de datos (guárdala) y la región más cercana.
2. En el menú abre **SQL Editor** → **New query**. Pega todo `supabase/schema.sql` y pulsa **Run**. Debe decir *Success*.
3. Crea tu clave familiar. En una consulta nueva ejecuta:

   ```sql
   select privado.definir_clave(replace(gen_random_uuid()::text, '-', ''));
   ```

   El resultado muestra cómo termina tu enlace (`#k=...`). **Cópialo y guárdalo**: la base solo conserva una huella y no puede mostrártelo después.
4. Abre **Project Settings** → **API Keys** y copia la clave **Publishable** (o **anon public**). La dirección (**Project URL**) está en **Project Settings** → **Data API** o en el botón **Connect**.
5. Pon ambos valores en `config.js`. Nunca uses la clave `secret` ni `service_role`.

## Publicar en GitHub Pages

En el repositorio: **Settings** → **Pages** → *Source*: **Deploy from a branch** → rama `main`, carpeta `/ (root)` → **Save**.

El enlace para la familia es:

```
https://itstinyvee.github.io/intercambio-deseos/#k=TU_CLAVE
```

## Tareas de mantenimiento

- **Borrar un perfil:** dentro de su carpeta en modo edición, botón **Borrar perfil** (desde otro celular, primero «Soy yo»). También se puede en Supabase → **Table Editor** → `avatares`.
- **Cambiar la clave** (si el enlace llegó a quien no debía): repite el paso 3 y reparte el enlace nuevo.
- Los proyectos gratuitos de Supabase se pausan tras varios días sin uso; se reactivan desde el panel.

## Fotos y links

Cada deseo puede llevar hasta 6 fotos y 5 links (solo `http` o `https`). Las fotos se reducen en el teléfono (máximo 800 px y menos de 150 KB), se guardan en la base de datos protegidas por la clave familiar y solo se descargan al abrir la carpeta de esa persona.

## Actualizar una base ya instalada

En Supabase → **SQL Editor** → **New query**, pega todo `supabase/actualizacion.sql` y pulsa **Run**. Conserva avatares, deseos, fotos y la clave familiar. Hazlo justo antes de publicar la versión nueva de la página.

## Qué protege y qué no

- Sin la clave no se puede leer ni escribir nada: las tablas tienen RLS sin políticas y todo pasa por funciones que la comprueban.
- Cualquiera **con** el enlace ve todas las listas y, usando «Soy yo», podría editar o borrar la de otra persona. Es un sistema de confianza familiar, sin cuentas.
