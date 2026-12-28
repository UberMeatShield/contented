import { DOCUMENT } from '@angular/common';
import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

// Gin renders this capability into the page shell. API access is enforced by
// the server; this only controls what the client offers.
export function canEdit(doc: Document): boolean {
  const flag = doc.querySelector('meta[name="contented-read-only"]');
  return !flag || flag.getAttribute('content') === 'false';
}

export const canOpenAdmin: CanActivateFn = () => canEdit(inject(DOCUMENT)) || inject(Router).parseUrl('/ui/video');
