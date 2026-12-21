const REVIEW_STATUS = Object.freeze({
  PUBLISHED: 'published', // visible to everyone, counted in ratings
  HIDDEN: 'hidden', // hidden by an admin, not visible and not counted
});

// A customer may edit their review for this many days after writing it.
const REVIEW_EDIT_WINDOW_DAYS = 30;

module.exports = { REVIEW_STATUS, REVIEW_EDIT_WINDOW_DAYS };
