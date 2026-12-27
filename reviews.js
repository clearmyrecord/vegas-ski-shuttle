'use strict';
const reviewForm = document.getElementById('reviewForm');
const reviewStatus = document.getElementById('reviewStatus');
const reviewEmail = 'Booking@ski.vegas';
const reviewPhone = '+17026067136';

function selectedRating() {
 const selected = reviewForm.querySelector('input[name="rating"]:checked');
 return selected ? Number(selected.value) : 0;
}
function syncReviewStars() {
 const value = selectedRating();
 reviewForm.querySelectorAll('.review-star-choice').forEach(label => label.classList.toggle('is-selected', Number(label.dataset.value) <= value));
}
reviewForm.querySelectorAll('input[name="rating"]').forEach(input => input.addEventListener('change', syncReviewStars));

function reviewMessage() {
 const data = new FormData(reviewForm);
 const rating = Number(data.get('rating'));
 return [
  'Hello Ski.Vegas,',
  '',
  'Here is my customer review:',
  '',
  'Rating: ' + rating + ' out of 5 stars',
  'Review: ' + String(data.get('review') || '').trim(),
  'Display name: ' + (String(data.get('displayName') || '').trim() || 'Anonymous'),
  'Trip month: ' + (String(data.get('tripMonth') || '').trim() || 'Not provided'),
  'Permission to publish on ski.vegas: ' + (data.get('publishPermission') === 'yes' ? 'Yes' : 'No')
 ].join('\n');
}
function validateReview() {
 if (!reviewForm.reportValidity()) {
  reviewStatus.textContent = 'Please choose a star rating and add your review before continuing.';
  return false;
 }
 if (!selectedRating()) {
  reviewStatus.textContent = 'Please select a rating from one to five stars.';
  reviewForm.querySelector('input[name="rating"]').focus();
  return false;
 }
 return true;
}
reviewForm.addEventListener('submit', event => {
 event.preventDefault();
 if (!validateReview()) return;
 const subject = 'Ski.Vegas customer review — ' + selectedRating() + ' out of 5 stars';
 reviewStatus.textContent = 'Your email app should open with the review. Press Send to submit it; it will not be posted automatically.';
 window.location.href = 'mailto:' + reviewEmail + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(reviewMessage());
});
document.getElementById('reviewText').addEventListener('click', () => {
 if (!validateReview()) return;
 reviewStatus.textContent = 'Your text app should open with the review. Press Send to submit it; it will not be posted automatically.';
 window.location.href = 'sms:' + reviewPhone + '?&body=' + encodeURIComponent(reviewMessage());
});
document.getElementById('reviewCopy').addEventListener('click', async () => {
 if (!validateReview()) return;
 const message = reviewMessage();
 try {
  await navigator.clipboard.writeText(message);
  reviewStatus.textContent = 'Review copied. Paste it into an email to ' + reviewEmail + ' or a text to (702) 606-7136, then press Send.';
 } catch (_) {
  const area = document.createElement('textarea');
  area.value = message;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.select();
  const copied = document.execCommand('copy');
  area.remove();
  reviewStatus.textContent = copied ? 'Review copied. Paste it into an email to ' + reviewEmail + ' or a text to (702) 606-7136, then press Send.' : 'Copy failed. Please use Email your review or Text your review instead.';
 }
});
