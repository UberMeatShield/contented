import { NgModule } from '@angular/core';
import { BrowserModule, Title } from '@angular/platform-browser';
import { provideHttpClient, withInterceptorsFromDi, withXhr } from '@angular/common/http';
import { RouterModule } from '@angular/router';

import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatDialogModule } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatPaginatorModule } from '@angular/material/paginator';
import { MatRippleModule } from '@angular/material/core';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatToolbarModule } from '@angular/material/toolbar';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { MatAutocompleteModule as MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatIconModule } from '@angular/material/icon';
import { MatTableModule } from '@angular/material/table';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBarModule } from '@angular/material/snack-bar';
import { MatMenuModule } from '@angular/material/menu';
import { MatRadioModule } from '@angular/material/radio';

import { ContentBrowserCmp } from './content_browser.cmp';
import { ContentedNavCmp } from './contented_nav.cmp';
import { SearchCmp, SearchDialog } from './search.cmp';
import { AdminSearchCmp } from './admin_search.cmp';
import { AdminContainersCmp } from './admin_containers.cmp';
import { ContainerCmp } from './container.cmp';
import { ContainerNavCmp } from './container_nav.cmp';
import { ContentedViewCmp } from './contented_view_cmp';
import { ContentViewCmp } from './content_view.cmp';
import { VideoBrowserCmp } from './video_browser.cmp';
import { VideoPreviewCmp, ScreenDialog } from './video_preview.cmp';
import { ContentedService } from './contented_service';
import { ScreensCmp } from './screens.cmp';
import { EditorContentCmp } from './editor_content.cmp';
import { SplashCmp } from './splash.cmp';
import { TagsCmp } from './tags.cmp';
import { VSCodeEditorCmp } from './vscode_editor.cmp';
import { TaskRequestCmp } from './taskrequest.cmp';
import { TasksCmp } from './tasks.cmp';
import { ErrorHandlerCmp, ErrorDialogCmp } from './error_handler.cmp';
import { ByteFormatterPipe, DurationFormatPipe } from './filters';
import { SafePipe } from './safe.pipe';

import { MonacoEditorCmp } from './monaco_editor.cmp';
import { FavoritesCmp } from './favorites.cmp';
import { PreviewContentCmp } from './preview_content.cmp';

@NgModule({
  declarations: [
    ContentBrowserCmp,
    ContentedNavCmp,
    ContentedViewCmp,
    ContainerCmp,
    ContainerNavCmp,
    ContentViewCmp,
    VideoBrowserCmp,
    VideoPreviewCmp,
    ScreenDialog,
    AdminSearchCmp,
    AdminContainersCmp,
    SearchCmp,
    SearchDialog,
    ScreensCmp,
    SplashCmp,
    FavoritesCmp,
    ByteFormatterPipe,
    DurationFormatPipe,
    SafePipe,
    EditorContentCmp,
    PreviewContentCmp,
    TagsCmp,
    TaskRequestCmp,
    TasksCmp,
    MonacoEditorCmp,
    VSCodeEditorCmp,
    ErrorHandlerCmp,
    ErrorDialogCmp,
  ],
  exports: [
    ContentBrowserCmp,
    ContentedNavCmp,
    ContentedViewCmp,
    ContainerCmp,
    ContainerNavCmp,
    AdminSearchCmp,
    AdminContainersCmp,
    SearchCmp,
    VideoBrowserCmp,
    ContentViewCmp,
    SearchDialog,
    TagsCmp,
    TaskRequestCmp,
    TasksCmp,
    VSCodeEditorCmp,
    ErrorHandlerCmp,
  ],
  imports: [
    BrowserModule,
    FormsModule,
    ReactiveFormsModule,
    RouterModule,
    MatProgressBarModule,
    MatCardModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatIconModule,
    MatPaginatorModule,
    MatRippleModule,
    MatProgressSpinnerModule,
    MatAutocompleteModule,
    MatToolbarModule,
    MatTableModule,
    MatSelectModule,
    MatSnackBarModule,
    MatMenuModule,
    MatRadioModule,
  ],
  providers: [ContentedService, Title, provideHttpClient(withXhr(), withInterceptorsFromDi())],
})
export class ContentedModule {}
