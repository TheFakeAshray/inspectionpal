export function errorText(error: unknown) {
  const message =
    error instanceof Error
      ? error.message
      : error && typeof error === 'object' && 'message' in error && typeof error.message === 'string'
        ? error.message
        : 'Something went wrong'

  if (/avoid_modes/i.test(message)) {
    return 'Run supabase/travel-preferences.sql in the Supabase SQL editor, then refresh. That adds travel preferences such as avoiding the bus.'
  }
  if (/commute_places|could not find the '(latitude|longitude)' column/i.test(message)) {
    return 'Run supabase/map-commute.sql in the Supabase SQL editor, then refresh. That adds the map and commute places.'
  }
  if (/could not find the '(bedrooms|bathrooms|carspaces|description)' column/i.test(message)) {
    return 'Run supabase/listing-details.sql in the Supabase SQL editor, then refresh. That adds beds, baths, car spaces, and the description.'
  }
  if (/relation .* does not exist|schema cache|Could not find the table|Could not find the function/i.test(message)) {
    return 'The database is not set up yet. Run supabase/schema.sql in the Supabase SQL editor, then refresh.'
  }
  if (/payload too large|exceeded the maximum|maximum allowed size|entity too large|size limit/i.test(message)) {
    return 'That file is too big for the project limit. The free plan often caps uploads at 50MB. Shorten the video, or raise the limit in Supabase Storage settings.'
  }
  return message
}
