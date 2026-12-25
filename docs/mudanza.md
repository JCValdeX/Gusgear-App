# Mudar Gusgear (entre la nube y el homelab)

La app se muda fácil: es la misma imagen de Docker en cualquier lado. Lo delicado son los
**datos**. Una mudanza planeada toma más o menos una hora de trabajo y entre 10 y 30 minutos con
la app cerrada.

> **Practícala primero con el entorno de Prueba**, con los datos de demostración.

## Antes del día

- [ ] El lugar nuevo ya tiene la app corriendo con una base de datos **vacía**, y responde en
      `/api/health`.
- [ ] Las mismas claves (Gmail, Gemini) puestas en el lugar nuevo, y `PUBLIC_URL` con la misma
      dirección de siempre.
- [ ] Avisa a los negocios: "el martes a las 6 a.m. Gusgear se detiene 20 minutos". Elige una
      hora en que nadie esté cobrando.

Necesitas Docker en tu computadora. Pon las dos direcciones de base de datos sin que se vean ni
queden en el historial:

```bash
read -s ORIGEN    # pega la dirección de la base vieja y Enter
read -s DESTINO   # pega la dirección de la base nueva y Enter
```

## El día de la mudanza

1. **Detén la app vieja**, para que nadie registre ventas a medio camino.
   En Fly: `fly scale count 0`.
2. **Copia la base de datos:**

   ```bash
   docker run --rm -i postgres:18 pg_dump --format=custom "$ORIGEN" > mudanza.dump
   docker run --rm -i postgres:18 pg_restore --no-owner --no-acl --clean --if-exists \
     --dbname="$DESTINO" < mudanza.dump
   ```

3. **Arranca la app nueva** (en Fly: `fly scale count 1`; en el homelab: `docker compose up -d`).
4. **Cambia el dominio** en Cloudflare → DNS: el registro de `gusgear` apunta al lugar nuevo.
5. **Revisa:** entra, mira las ventas de ayer y cobra un pedido de prueba (y cancélalo).
6. **Guarda la app vieja apagada unos días**, por si hay que regresar. Si regresas, repite estos
   pasos al revés: las ventas nuevas están en la base nueva.

Las sesiones viven en la base de datos: nadie tiene que volver a iniciar sesión. Los límites de
intentos vuelven a cero (viven en memoria), y eso no afecta a nadie.

## Si solo mueves el servidor

Si la base de datos se queda donde está (por ejemplo, en Neon), no hay que copiar datos: arranca
la app en el lugar nuevo con la misma `DATABASE_URL`, cambia el dominio y apaga la vieja. Ojo con
el encabezado de la dirección real (`CLIENT_IP_HEADER`):

| Detrás de | Valor |
|---|---|
| Fly.io | `fly-client-ip` |
| Cloudflare (Tunnel o nube naranja) | `cf-connecting-ip` |

Solo se confía en ese encabezado si la app **no** se puede abrir sin pasar por ese intermediario.
