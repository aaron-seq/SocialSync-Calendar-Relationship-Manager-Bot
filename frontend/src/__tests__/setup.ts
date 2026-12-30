import '@testing-library/jest-dom';

// jsdom has no modal dialog methods. Leave Tab and focus restoration to the component.
if (!HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
    this.querySelector<HTMLElement>('[autofocus]')?.focus();
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
}
