function markReviewed(reviewed) {
  return this.setStatus(reviewed === true ? 'in_review' : 'new');
}

function setStatus(status) {
  var valid = ['new', 'in_review', 'recovered', 'accepted'];
  var normalized = valid.indexOf(status) >= 0 ? status : 'new';
  PricingCustomer.Review.make({
    id: this.id,
    customer: this,
    reviewed: normalized !== 'new',
    status: normalized,
    reviewedBy: User.myUser().id
  }).upsert();
  return PricingCustomer.Review.forId(this.id);
}
