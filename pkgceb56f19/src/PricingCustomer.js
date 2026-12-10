function markReviewed(reviewed) {
  var review = PricingCustomer.Review.make({
    id: this.id,
    customer: PricingCustomer.make({ id: this.id }),
    reviewed: reviewed === true,
    reviewedBy: User.myUser().id,
  });
  review.upsert();
  return PricingCustomer.Review.forId(this.id);
}
