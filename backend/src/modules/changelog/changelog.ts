/**
 * What changed in each version, for users (the /changelog page and the "SyncSekai was updated"
 * notification). Newest first. Add an entry with every deploy users would notice; the version is
 * the deploy date (one per day: several deploys the same day share it). Plain words, no internals.
 */
export interface ReleaseChange {
  en: string;
  es: string;
}
export interface Release {
  version: string; // YYYY.MM.DD
  date: string; // YYYY-MM-DD
  changes: ReleaseChange[];
}

export const CHANGELOG: Release[] = [
  {
    version: '2026.12.06',
    date: '2026-12-06',
    changes: [
      { en: 'New: a Statistics page with hours watched, streaks, top anime, genres and studios, for all time or year by year. The figures now come from your real history.', es: 'Nuevo: página de Estadísticas con horas vistas, rachas, animes, géneros y estudios favoritos, de siempre o año a año. Las cifras salen ahora de tu historial real.' },
      { en: 'New: a public stats card for your GitHub README or profile, with your photo and the background you choose. Switch it on in Statistics, it is off by default.', es: 'Nuevo: una tarjeta pública de estadísticas para tu README de GitHub o tu perfil, con tu foto y el fondo que elijas. Actívala en Estadísticas; viene apagada.' },
      { en: 'Share your profile: paste syncsekai.com/u/<your name> in Discord, WhatsApp or X and your stats card shows up. The card also comes as an image and as code for AniList, forums (BBCode) and HTML.', es: 'Comparte tu perfil: pega syncsekai.com/u/<tu nombre> en Discord, WhatsApp o X y aparece tu tarjeta. La tarjeta también viene como imagen y como código para AniList, foros (BBCode) y HTML.' },
      { en: 'Statistics: your most watched anime as cards with their banner, and a cleaner set of four figures.', es: 'Estadísticas: tus animes más vistos como tarjetas con su banner, y cuatro cifras más claras.' },
      { en: 'On phones: buttons and labels no longer break onto two lines, and the screen no longer zooms in when you tap a text field.', es: 'En el móvil: los botones y etiquetas ya no se parten en dos líneas y la pantalla ya no hace zoom al tocar un campo de texto.' },
      { en: 'Profile: add a banner. It is also the background of your stats card.', es: 'Perfil: añade un banner; también sirve de fondo para tu tarjeta de estadísticas.' },
      { en: "What's new: tell us what you like with the 👍 and 👎 next to each change.", es: 'Novedades: dinos qué te gusta con el 👍 y el 👎 junto a cada cambio.' },
      { en: 'New: press Ctrl+K (⌘K on Mac) anywhere to jump to a page, search the catalog or test a title.', es: 'Nuevo: pulsa Ctrl+K (⌘K en Mac) en cualquier sitio para ir a una página, buscar en el catálogo o probar un título.' },
      { en: 'You can now install SyncSekai as an app from your browser.', es: 'Ahora puedes instalar SyncSekai como app desde el navegador.' },
      { en: 'Several parts of the interface look better.', es: 'Mejoras visuales en varias partes de la interfaz.' },
    ],
  },
  {
    version: '2026.12.02',
    date: '2026-12-02',
    changes: [
      { en: 'New: this changelog. You get a notification whenever SyncSekai is updated.', es: 'Nuevo: este historial de cambios. Te llega una notificación cada vez que se actualiza SyncSekai.' },
      { en: 'Mappings: tick several pending mappings and approve or discard them at once, or approve all pending ones.', es: 'Mapeos: marca varios mapeos pendientes y apruébalos o descártalos a la vez, o aprueba todos los pendientes.' },
      { en: 'Mappings: a title tester shows which anime a title would sync to, and why, before you watch it.', es: 'Mapeos: un probador de títulos te dice a qué anime se sincronizaría un título, y por qué, antes de verlo.' },
      { en: 'Mappings: a new "Automatic" tab lists the matches SyncSekai made by itself, with their confidence and date.', es: 'Mapeos: la pestaña «Automáticos» muestra los vínculos que hizo SyncSekai solo, con su confianza y fecha.' },
      { en: 'Mappings: one server season can be split into episode ranges that point to different anime (e.g. two cours).', es: 'Mapeos: una temporada del servidor se puede dividir en rangos de episodios que apunten a distintos anime (por ejemplo, dos cours).' },
      { en: 'Catalog: a single ⚠ marker on a cover tells you when a mapping waits for approval or the last sync failed.', es: 'Catálogo: un único aviso ⚠ en la portada indica si un mapeo espera aprobación o si falló la última sincronización.' },
      { en: 'Catalog: choose which title to show: default, romaji, English or native.', es: 'Catálogo: elige qué título mostrar: por defecto, romaji, inglés u original.' },
      { en: 'Catalog: covers tilt toward the cursor like behind glass, and the top bar is now a single glass sheet.', es: 'Catálogo: las portadas se inclinan hacia el cursor como tras un cristal, y la barra superior es una sola lámina de cristal.' },
      { en: 'Fixed the rating stars, which looked misaligned when half filled.', es: 'Arregladas las estrellas de la calificación, que se veían desalineadas a medio rellenar.' },
      { en: 'Pages of the dashboard show a loading indicator right away when you open them.', es: 'Las páginas del panel muestran un indicador de carga en cuanto las abres.' },
    ],
  },
  {
    version: '2026.11.29',
    date: '2026-11-29',
    changes: [
      { en: 'Covers of anime with very long titles load correctly.', es: 'Las portadas de anime con títulos muy largos cargan bien.' },
    ],
  },
  {
    version: '2026.11.04',
    date: '2026-11-04',
    changes: [
      { en: 'Mappings made from a Kitsu search result now carry the right AniList and MyAnimeList entries.', es: 'Los mapeos hechos con un resultado de Kitsu llevan ya las entradas correctas de AniList y MyAnimeList.' },
      { en: 'Failed syncs are grouped by reason so they are easier to review.', es: 'Las sincronizaciones fallidas se agrupan por motivo para revisarlas mejor.' },
    ],
  },
  {
    version: '2026.10.22',
    date: '2026-10-22',
    changes: [
      { en: 'Rewatches are recognised and synced as such.', es: 'Los re-visionados se reconocen y se sincronizan como tales.' },
      { en: 'You are warned when a tracker rejects your saved login, with a link to reconnect it.', es: 'Te avisamos cuando un tracker rechaza tu sesión guardada, con un enlace para volver a conectarlo.' },
    ],
  },
];
