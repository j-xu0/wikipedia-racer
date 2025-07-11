import * as cheerio from 'cheerio';

const htmlString = `

<!DOCTYPE html><html lang="en" dir="ltr"
   prefix="content: http://purl.org/rss/1.0/modules/content/ dc: http://purl.org/dc/terms/ foaf: http://xmlns.com/foaf/0.1/ rdfs: http://www.w3.org/2000/01/rdf-schema# sioc: http://rdfs.org/sioc/ns# sioct: http://rdfs.org/sioc/types# skos: http://www.w3.org/2004/02/skos/core# xsd: http://www.w3.org/2001/XMLSchema# schema: http://schema.org/ v: http://www.w3.org/2006/vcard/ns#">

<head>
  <meta http-equiv="Content-Type" content="text/html; charset=utf-8" />
<meta about="/food-services-information/dietary-types/vegetarian" typeof="skos:Concept" property="rdfs:label skos:prefLabel" content="Vegetarian" />
<script type="text/x-mathjax-config">MathJax.Hub.Config({
  extensions: ['tex2jax.js'],
  jax: ['input/TeX'],
  MMLorHTML: { prefer: { Firefox: "MML" }},
  tex2jax: {
    displayMath: [ ['\\[','\\]'] ],
    inlineMath: [ ['\\(','\\)'] ],
    processEscapes: true,
    processClass: 'page',
    ignoreClass: 'html'
  },
  showProcessingMessages: false,
  messageStyle: 'none'
});
</script><meta http-equiv="X-UA-Compatible" content="IE=edge" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<link rel="image_src" href="https://uwaterloo.ca/university-of-waterloo-logo-152.png" />
<link rel="canonical" href="https://uwaterloo.ca/food-services-information/locations-and-hours/daily-menu" />
<link rel="shortlink" href="https://uwaterloo.ca/food-services-information/locations-and-hours/daily-menu" />
<meta property="og:site_name" content="UW Food Services" />
<meta property="og:type" content="article" />
<meta property="og:url" content="https://uwaterloo.ca/food-services-information/locations-and-hours/daily-menu" />
<meta property="og:title" content="Daily menu | UW Food Services" />
<meta property="og:image" content="https://uwaterloo.ca/university-of-waterloo-logo-152.png" />
<meta name="twitter:card" content="summary" />
<meta name="twitter:url" content="https://uwaterloo.ca/food-services-information/locations-and-hours/daily-menu" />
<meta name="twitter:title" content="Daily menu | UW Food Services" />
<meta name="twitter:image" content="https://uwaterloo.ca/university-of-waterloo-logo-152.png" />
  <link rel="shortcut icon" href="/favicon.ico" type="image/vnd.microsoft.icon" />
  <title>Daily menu | UW Food Services | University of Waterloo</title>
  <meta name="msapplication-navbutton-color" content="#000000" />
  <meta name="msapplication-TileColor" content="#000000"/>
  <meta name="msapplication-square70x70logo" content="/university-of-waterloo-logo-tile-70.png"/>
  <meta name="msapplication-square150x150logo" content="/university-of-waterloo-logo-tile-150.png"/>
  <meta name="msapplication-wide310x150logo" content="/university-of-waterloo-logo-tile-310x150.png"/>
  <meta name="msapplication-square310x310logo" content="/university-of-waterloo-logo-tile-310.png"/>
  <link rel="apple-touch-icon" href="/university-of-waterloo-logo-57.png" sizes="57x57">
  <link rel="apple-touch-icon" href="/university-of-waterloo-logo-72.png" sizes="72x72">
  <link rel="apple-touch-icon" href="/university-of-waterloo-logo-76.png" sizes="76x76">
  <link rel="apple-touch-icon" href="/university-of-waterloo-logo-114.png" sizes="114x114">
  <link rel="apple-touch-icon" href="/university-of-waterloo-logo-120.png" sizes="120x120">
  <link rel="apple-touch-icon" href="/university-of-waterloo-logo-144.png" sizes="144x144">
  <link rel="apple-touch-icon" href="/university-of-waterloo-logo-152.png" sizes="152x152">
  <link rel="preconnect" href="https://fonts.gstatic.com">
  <link href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@500;700&display=swap" rel="stylesheet">
  <link href="https://fonts.googleapis.com/css2?family=Barlow:wght@300;500&display=swap" rel="stylesheet">
  <link type="text/css" rel="stylesheet" href="https://uwaterloo.ca/food-services-information/sites/ca.food-services-information/files/css/css_7BvI_l7eDWFD3dUPOUEhQpI5k1M2ZhfInm3TlrGcP8Q.css" media="all" />
<link type="text/css" rel="stylesheet" href="https://uwaterloo.ca/food-services-information/sites/ca.food-services-information/files/css/css_G4OQrjqCm7T5hzdKdgyUOYJTPGeMD-XNqFOsx_lfiO0.css" media="all" />
<link type="text/css" rel="stylesheet" href="https://uwaterloo.ca/food-services-information/sites/ca.food-services-information/files/css/css_klw8zTUP88ap7iKicicLJ5--jinljFcndQCcK8Dkypg.css" media="all" />
<link type="text/css" rel="stylesheet" href="https://uwaterloo.ca/food-services-information/sites/ca.food-services-information/files/css/css_ZMgfVYnh1sPiTs4MmC9UgQlpEjVZ_FwlPKmqFss6TwY.css" media="screen" />
<link type="text/css" rel="stylesheet" href="https://uwaterloo.ca/food-services-information/sites/ca.food-services-information/files/css/css_2JLDvGxf2-3-DGZmUS38xxEclVyTFvzAbWOf7TdURUM.css" media="all" />
<link type="text/css" rel="stylesheet" href="https://uwaterloo.ca/food-services-information/sites/ca.food-services-information/files/css/css_E9Jx7KnM-yqRxjhPa8EV5J8WR_ykPxCCDdg2xV3lpFg.css" media="screen" />
<link type="text/css" rel="stylesheet" href="https://uwaterloo.ca/food-services-information/sites/ca.food-services-information/files/css/css_kcXy1sBY4hQO1tzRk4bsYV2NBbXPuCsVg93FtIfgyec.css" media="all" />
<link type="text/css" rel="stylesheet" href="https://uwaterloo.ca/food-services-information/sites/ca.food-services-information/files/css/css_d4SkSd-lFQfeSQUZk7BY2pqeCO9gvH4wCkjlxQzN2I0.css" media="screen" />
<link type="text/css" rel="stylesheet" href="https://uwaterloo.ca/food-services-information/sites/ca.food-services-information/files/css/css_wgadf3ium--lIxyzQnxTSRWmaUw6M8oImuRHd_9HzBo.css" media="all" />
<link type="text/css" rel="stylesheet" href="https://uwaterloo.ca/food-services-information/sites/ca.food-services-information/files/css/css_4eoxh_a3Rj545xVaY4Ep-gKHeFiYVa8wr__wQYXy-bw.css" media="all" />
<link type="text/css" rel="stylesheet" href="https://uwaterloo.ca/food-services-information/sites/ca.food-services-information/files/css/css_haQ_XeIfHzzYkTN4SNgkpVcF9XacIi21Aw3qmTwh02g.css" media="print" />
  <script src="https://uwaterloo.ca/food-services-information/sites/ca.food-services-information/files/js/js_EINX0RyDuejgOTX0v3rOO8qSBTw99EJ3TzWorxlEdmY.js"></script>
<script src="https://uwaterloo.ca/food-services-information/sites/ca.food-services-information/files/js/js_s7yA-hwRxnKty__ED6DuqmTMKG39xvpRyrtyCrbWH4M.js"></script>
<script src="https://uwaterloo.ca/food-services-information/sites/ca.food-services-information/files/js/js_t57Mrz-9fLGuaYSWgfxJMolwG0mcFvk2-wQYMsciBxw.js"></script>
<script src="https://uwaterloo.ca/food-services-information/sites/ca.food-services-information/files/js/js_bwswYDDWiXFz4GlqFbQbWZD938HJC7TkrF0KU5gL8ds.js"></script>
<script src="https://uwaterloo.ca/food-services-information/sites/ca.food-services-information/files/js/js_hOPkek4l6XrrnIE2bPPuzN8gfVj_WQiDuGpTcq4l3vA.js"></script>
<script src="https://cdnjs.cloudflare.com/ajax/libs/mathjax/2.7.0/MathJax.js?config=TeX-AMS-MML_HTMLorMML"></script>
<script src="https://uwaterloo.ca/food-services-information/sites/ca.food-services-information/files/js/js_hFeiisT_0ji1t8NuVawaMCoBa7qcj5IB5y2OH2K9_tw.js"></script>
<script src="https://uwaterloo.ca/food-services-information/sites/ca.food-services-information/files/js/js_QMpGcHFCyhbp4LgDYZZQchJVr9KTBMwxIImEqmjW9ko.js"></script>
<script>
<!--//--><![CDATA[//><!--
jQuery.extend(Drupal.settings, {"basePath":"\/food-services-information\/","pathPrefix":"","setHasJsCookie":0,"ajaxPageState":{"theme":"uw_fdsu_theme_resp","theme_token":"KXTnCN39ebwAL6wHdtkzmEZBAiEXBeuyM9hjvHUOzfQ","jquery_version":"1.8","js":{"profiles\/uw_base_profile\/modules\/contrib\/responsive_tables_filter\/tablesaw\/js\/tablesaw.stackonly.jquery.js":1,"profiles\/uw_base_profile\/modules\/contrib\/responsive_tables_filter\/tablesaw\/js\/tablesaw-init.js":1,"0":1,"profiles\/uw_base_profile\/modules\/contrib\/eu_cookie_compliance\/js\/eu_cookie_compliance.min.js":1,"https:\/\/uwaterloo.ca\/food-services-information\/sites\/ca.food-services-information\/files\/google_tag\/primary\/google_tag.script.js":1,"profiles\/uw_base_profile\/modules\/contrib\/jquery_update\/replace\/jquery\/1.8\/jquery.min.js":1,"misc\/jquery-extend-3.4.0.js":1,"misc\/jquery-html-prefilter-3.5.0-backport.js":1,"misc\/jquery.once.js":1,"misc\/drupal.js":1,"profiles\/uw_base_profile\/modules\/contrib\/jquery_update\/replace\/ui\/ui\/minified\/jquery.ui.core.min.js":1,"profiles\/uw_base_profile\/modules\/contrib\/jquery_update\/replace\/ui\/ui\/minified\/jquery.ui.datepicker.min.js":1,"misc\/ui\/jquery.ui.datepicker-1.13.0-backport.js":1,"modules\/locale\/locale.datepicker.js":1,"profiles\/uw_base_profile\/modules\/contrib\/date\/date_popup\/jquery.timeentry.pack.js":1,"profiles\/uw_base_profile\/modules\/contrib\/eu_cookie_compliance\/js\/jquery.cookie-1.4.1.min.js":1,"profiles\/uw_base_profile\/modules\/contrib\/jquery_update\/replace\/misc\/jquery.form.min.js":1,"misc\/ajax.js":1,"profiles\/uw_base_profile\/modules\/contrib\/jquery_update\/js\/jquery_update.js":1,"profiles\/uw_base_profile\/modules\/custom\/ckeditor_socialmedia\/js\/ckeditor_socialmedia.js":1,"profiles\/uw_base_profile\/modules\/custom\/media_link\/mediaelement\/mediaelement-and-player.min.js":1,"profiles\/uw_base_profile\/modules\/custom\/media_link\/media_link.js":1,"profiles\/uw_base_profile\/modules\/contrib\/responsive_menu_combined\/js\/responsive_menu_combined.js":1,"profiles\/uw_base_profile\/modules\/features\/uw_ct_embedded_facts_and_figures\/js\/uw_ct_embedded_facts_and_figures.js":1,"profiles\/uw_base_profile\/modules\/features\/uw_ct_embedded_timeline\/js\/uw_ct_embedded_timeline.js":1,"profiles\/uw_base_profile\/modules\/features\/uw_ct_image_gallery\/js\/uw_ct_image_gallery.js":1,"profiles\/uw_base_profile\/modules\/contrib\/mathjax\/mathjax.js":1,"profiles\/uw_base_profile\/libraries\/colorbox\/jquery.colorbox-min.js":1,"profiles\/uw_base_profile\/modules\/contrib\/colorbox\/js\/colorbox.js":1,"profiles\/uw_base_profile\/modules\/contrib\/colorbox\/styles\/default\/colorbox_style.js":1,"profiles\/uw_base_profile\/modules\/contrib\/better_exposed_filters\/better_exposed_filters.js":1,"profiles\/uw_base_profile\/modules\/contrib\/date\/date_popup\/date_popup.js":1,"profiles\/uw_base_profile\/modules\/contrib\/field_group\/field_group.js":1,"profiles\/uw_base_profile\/modules\/features\/uw_ct_embedded_facts_and_figures\/js\/d3_tip_min.js":1,"profiles\/uw_base_profile\/modules\/features\/uw_ct_embedded_facts_and_figures\/js\/jquery-circliful\/js\/jquery.circliful.min.js":1,"profiles\/uw_base_profile\/libraries\/d3\/d3.min.js":1,"profiles\/uw_base_profile\/modules\/contrib\/views\/js\/base.js":1,"misc\/progress.js":1,"profiles\/uw_base_profile\/modules\/contrib\/views_load_more\/views_load_more.js":1,"profiles\/uw_base_profile\/modules\/contrib\/views\/js\/ajax_view.js":1,"profiles\/uw_base_profile\/modules\/features\/uw_ct_promo_item\/js\/uw_promo_random.js":1,"profiles\/uw_base_profile\/modules\/features\/uw_ct_promo_item\/js\/reload_twitter.js":1,"profiles\/uw_base_profile\/modules\/contrib\/ctools\/js\/modal.js":1,"https:\/\/cdnjs.cloudflare.com\/ajax\/libs\/mathjax\/2.7.0\/MathJax.js?config=TeX-AMS-MML_HTMLorMML":1,"profiles\/uw_base_profile\/libraries\/OwlCarousel\/owl-carousel\/owl.carousel.js":1,"profiles\/uw_base_profile\/themes\/uw_fdsu_theme\/scripts\/expandable.js":1,"profiles\/uw_base_profile\/modules\/custom\/uw_header_search\/uw_header_search.js":1,"profiles\/uw_base_profile\/themes\/uw_core_theme\/scripts\/searchtext.js":1,"profiles\/uw_base_profile\/themes\/uw_fdsu_theme_resp\/scripts\/resp.js":1},"css":{"modules\/system\/system.messages.css":1,"misc\/ui\/jquery.ui.core.css":1,"misc\/ui\/jquery.ui.theme.css":1,"misc\/ui\/jquery.ui.datepicker.css":1,"profiles\/uw_base_profile\/modules\/contrib\/date\/date_popup\/themes\/jquery.timeentry.css":1,"modules\/aggregator\/aggregator.css":1,"profiles\/uw_base_profile\/modules\/contrib\/calendar\/css\/calendar_multiday.css":1,"profiles\/uw_base_profile\/modules\/custom\/ckeditor_socialmedia\/css\/ckeditor_socialmedia.css":1,"modules\/comment\/comment.css":1,"profiles\/uw_base_profile\/modules\/contrib\/date\/date_popup\/themes\/datepicker.1.7.css":1,"profiles\/uw_base_profile\/modules\/contrib\/date\/date_repeat_field\/date_repeat_field.css":1,"modules\/field\/theme\/field.css":1,"profiles\/uw_base_profile\/modules\/custom\/media_link\/mediaelement\/mediaelementplayer.css":1,"modules\/node\/node.css":1,"profiles\/uw_base_profile\/modules\/contrib\/office_hours\/office_hours.css":1,"profiles\/uw_base_profile\/modules\/contrib\/responsive_menu_combined\/css\/responsive_menu_combined.css":1,"modules\/search\/search.css":1,"profiles\/uw_base_profile\/modules\/contrib\/search_krumo\/search_krumo.css":1,"modules\/user\/user.css":1,"profiles\/uw_base_profile\/modules\/custom\/uw_a11y\/css\/uw_a11y.css":1,"profiles\/uw_base_profile\/modules\/features\/uw_ct_bibliography\/css\/uw_ct_bibliography.css":1,"profiles\/uw_base_profile\/modules\/features\/uw_ct_custom_listing\/css\/uw_ct_custom_listing.css":1,"profiles\/uw_base_profile\/modules\/features\/uw_ct_embedded_facts_and_figures\/cs\/uw_ct_embedded_facts_and_figures.css":1,"profiles\/uw_base_profile\/modules\/features\/uw_ct_embedded_timeline\/css\/uw_ct_embedded_timeline.css":1,"sites\/ca.food-services-information\/modules\/uw_ct_food\/css\/uw_ct_food.css":1,"profiles\/uw_base_profile\/modules\/features\/uw_ct_image_gallery\/css\/image-galleries.css":1,"profiles\/uw_base_profile\/modules\/features\/uw_ct_image_gallery\/css\/uw_ct_image_gallery.css":1,"profiles\/uw_base_profile\/modules\/features\/uw_ct_project\/css\/uw_ct_project.css":1,"profiles\/uw_base_profile\/modules\/features\/uw_ct_promo_item\/css\/uw_ct_promo_item.css":1,"profiles\/uw_base_profile\/modules\/features\/uw_ct_special_alert\/uw_ct_special_alert.css":1,"profiles\/uw_base_profile\/modules\/custom\/uw_display_writer_tips\/css\/uw_display_writer_tips.css":1,"profiles\/uw_base_profile\/modules\/features\/uw_feed_webresources_news\/css\/uw_feed_webresources_news.css":1,"sites\/ca.food-services-information\/modules\/uw_food_services\/css\/uw_food_services.css":1,"profiles\/uw_base_profile\/modules\/features\/uw_gmap_config\/css\/uw_gmap_config.css":1,"profiles\/uw_base_profile\/modules\/custom\/uw_org_chart\/css\/uw_org_chart.css":1,"profiles\/uw_base_profile\/modules\/features\/uw_site_fdsu\/css\/eu_cookie_compliance.bare.css":1,"profiles\/uw_base_profile\/modules\/custom\/uw_video_embed\/css\/uw_video_embed.css":1,"profiles\/uw_base_profile\/modules\/features\/uw_wb_config\/css\/uw_wb_config.css":1,"profiles\/uw_base_profile\/modules\/features\/uw_wysiwyg_ckeditor\/css\/uw_wysiwyg_ckeditor.css":1,"profiles\/uw_base_profile\/modules\/contrib\/responsive_tables_filter\/tablesaw\/css\/tablesaw.stackonly-base.css":1,"profiles\/uw_base_profile\/modules\/contrib\/responsive_tables_filter\/tablesaw\/css\/tablesaw.stackonly-responsive.css":1,"profiles\/uw_base_profile\/modules\/contrib\/biblio\/biblio.css":1,"profiles\/uw_base_profile\/modules\/contrib\/colorbox\/styles\/default\/colorbox_style.css":1,"profiles\/uw_base_profile\/modules\/contrib\/ctools\/css\/ctools.css":1,"profiles\/uw_base_profile\/modules\/features\/uw_ct_embedded_facts_and_figures\/js\/jquery-circliful\/css\/jquery.circliful.css":1,"modules\/taxonomy\/taxonomy.css":1,"profiles\/uw_base_profile\/libraries\/OwlCarousel\/owl-carousel\/owl.carousel.css":1,"profiles\/uw_base_profile\/themes\/uw_fdsu_theme_resp\/css\/rwd.css":1,"profiles\/uw_base_profile\/themes\/uw_fdsu_theme_resp\/css\/colors.css":1,"profiles\/uw_base_profile\/themes\/uw_fdsu_theme_resp\/css\/resp.css":1,"profiles\/uw_base_profile\/themes\/uw_fdsu_theme_resp\/css\/global-message.css":1,"profiles\/uw_base_profile\/themes\/uw_fdsu_theme_resp\/css\/print.css":1}},"colorbox":{"opacity":"0.85","current":"{current} of {total}","previous":"\u00ab Prev","next":"Next \u00bb","close":"Close","maxWidth":"98%","maxHeight":"98%","fixed":true,"mobiledetect":true,"mobiledevicewidth":"480px","file_public_path":"\/food-services-information\/sites\/ca.food-services-information\/files","specificPagesDefaultValue":"admin*\nimagebrowser*\nimg_assist*\nimce*\nnode\/add\/*\nnode\/*\/edit\nprint\/*\nprintpdf\/*\nsystem\/ajax\nsystem\/ajax\/*"},"better_exposed_filters":{"datepicker":false,"slider":false,"settings":[],"autosubmit":false,"views":{"uw_fs_view_daily_menu":{"displays":{"page":{"filters":{"field_uw_fs_dm_date_value":{"required":false}}}}},"uw_ct_special_alert_block":{"displays":{"block":{"filters":[]}}},"uw_dm_dietary_types_legend":{"displays":{"dietary_types_legend":{"filters":[]}}},"manage_promotional_items":{"displays":{"promotional_block_sticky":{"filters":[]},"promotional_block":{"filters":[]}}}}},"jquery":{"ui":{"datepicker":{"isRTL":false,"firstDay":0}}},"datePopup":{"edit-field-uw-fs-dm-date-value-value-datepicker-popup-0":{"func":"datepicker","settings":{"changeMonth":true,"changeYear":true,"autoPopUp":"focus","closeAtTop":false,"speed":"immediate","firstDay":0,"dateFormat":"yy-mm-dd","yearRange":"-3:+3","fromTo":false,"defaultDate":"0y"}}},"urlIsAjaxTrusted":{"\/food-services-information\/locations-and-hours\/daily-menu":true,"\/food-services-information\/views\/ajax":true},"field_group":{"fieldset":"full"},"views":{"ajax_path":"\/food-services-information\/views\/ajax","ajaxViews":{"views_dom_id:41a22415b0350bcc920e370e02ab41a5":{"view_name":"manage_promotional_items","view_display_id":"promotional_block_sticky","view_args":"","view_path":"locations-and-hours\/daily-menu","view_base_path":"admin\/workbench\/create\/promotional-items-sticky\/rearrange","view_dom_id":"41a22415b0350bcc920e370e02ab41a5","pager_element":0},"views_dom_id:86beb20f49aebaea399fe69c39ba2835":{"view_name":"manage_promotional_items","view_display_id":"promotional_block","view_args":"","view_path":"locations-and-hours\/daily-menu","view_base_path":"admin\/workbench\/create\/promotional-items\/rearrange","view_dom_id":"86beb20f49aebaea399fe69c39ba2835","pager_element":0}}},"eu_cookie_compliance":{"cookie_policy_version":"1.0.0","popup_enabled":1,"popup_agreed_enabled":0,"popup_hide_agreed":0,"popup_clicking_confirmation":1,"popup_scrolling_confirmation":0,"popup_html_info":"\u003Cdiv class=\u0022eu-cookie-compliance-banner eu-cookie-compliance-banner-info eu-cookie-compliance-banner--default\u0022\u003E\n  \u003Cdiv class=\u0022popup-content info\u0022\u003E\n        \u003Cdiv id=\u0022popup-text\u0022\u003E\n      \u003Ch2\u003EWe use cookies on this site to enhance the user experience.\u003C\/h2\u003E\u003Cp\u003ESelect \u0027Accept all\u0027 to agree and continue. You consent to our cookies if you continue to use this website.\u003C\/p\u003E          \u003C\/div\u003E\n    \n    \u003Cdiv id=\u0022popup-buttons\u0022 class=\u0022\u0022\u003E\n            \u003Cbutton type=\u0022button\u0022 class=\u0022agree-button eu-cookie-compliance-default-button\u0022\u003EAccept all\u003C\/button\u003E\n          \u003C\/div\u003E\n  \u003C\/div\u003E\n\u003C\/div\u003E","use_mobile_message":false,"mobile_popup_html_info":"\u003Cdiv class=\u0022eu-cookie-compliance-banner eu-cookie-compliance-banner-info eu-cookie-compliance-banner--default\u0022\u003E\n  \u003Cdiv class=\u0022popup-content info\u0022\u003E\n        \u003Cdiv id=\u0022popup-text\u0022\u003E\n                \u003C\/div\u003E\n    \n    \u003Cdiv id=\u0022popup-buttons\u0022 class=\u0022\u0022\u003E\n            \u003Cbutton type=\u0022button\u0022 class=\u0022agree-button eu-cookie-compliance-default-button\u0022\u003EAccept all\u003C\/button\u003E\n          \u003C\/div\u003E\n  \u003C\/div\u003E\n\u003C\/div\u003E\n","mobile_breakpoint":"768","popup_html_agreed":"\u003Cdiv\u003E\n  \u003Cdiv class=\u0022popup-content agreed\u0022\u003E\n    \u003Cdiv id=\u0022popup-text\u0022\u003E\n      \u003Ch2\u003EThank you for accepting cookies\u003C\/h2\u003E\u003Cp\u003EYou can now hide this message or find out more about cookies.\u003C\/p\u003E    \u003C\/div\u003E\n    \u003Cdiv id=\u0022popup-buttons\u0022\u003E\n      \u003Cbutton type=\u0022button\u0022 class=\u0022hide-popup-button eu-cookie-compliance-hide-button\u0022\u003EHide\u003C\/button\u003E\n          \u003C\/div\u003E\n  \u003C\/div\u003E\n\u003C\/div\u003E","popup_use_bare_css":1,"popup_height":"auto","popup_width":"100%","popup_delay":1000,"popup_link":"\/food-services-information\/","popup_link_new_window":1,"popup_position":null,"fixed_top_position":1,"popup_language":"en","store_consent":false,"better_support_for_screen_readers":0,"reload_page":0,"domain":"","domain_all_sites":1,"popup_eu_only_js":0,"cookie_lifetime":100,"cookie_session":false,"disagree_do_not_show_popup":0,"method":"default","allowed_cookies":"","withdraw_markup":"\u003Cbutton type=\u0022button\u0022 class=\u0022eu-cookie-withdraw-tab\u0022\u003EPrivacy settings\u003C\/button\u003E\n\u003Cdiv class=\u0022eu-cookie-withdraw-banner\u0022\u003E\n  \u003Cdiv class=\u0022popup-content info\u0022\u003E\n    \u003Cdiv id=\u0022popup-text\u0022\u003E\n      \u003Ch2\u003EWe use cookies on this site to enhance the user experience.\u003C\/h2\u003E\u003Cp\u003EYou have given your consent for us to set cookies.\u003C\/p\u003E    \u003C\/div\u003E\n    \u003Cdiv id=\u0022popup-buttons\u0022\u003E\n      \u003Cbutton type=\u0022button\u0022 class=\u0022eu-cookie-withdraw-button\u0022\u003EWithdraw consent\u003C\/button\u003E\n    \u003C\/div\u003E\n  \u003C\/div\u003E\n\u003C\/div\u003E\n","withdraw_enabled":false,"withdraw_button_on_info_popup":null,"cookie_categories":[],"cookie_categories_details":[],"enable_save_preferences_button":null,"cookie_name":"","cookie_value_disagreed":"0","cookie_value_agreed_show_thank_you":"1","cookie_value_agreed":"2","containing_element":"body","automatic_cookies_removal":"","close_button_action":""},"currentPath":"locations-and-hours\/daily-menu","currentPathIsAdmin":false,"CToolsModal":{"loadingText":"Loading...","closeText":"","closeImage":"\u003Cimg typeof=\u0022foaf:Image\u0022 src=\u0022https:\/\/uwaterloo.ca\/food-services-information\/profiles\/uw_base_profile\/modules\/custom\/uw_header_search\/images\/spacer.png\u0022 alt=\u0022\u0022 title=\u0022\u0022 \/\u003E","throbber":"\u003Cimg typeof=\u0022foaf:Image\u0022 src=\u0022https:\/\/uwaterloo.ca\/food-services-information\/profiles\/uw_base_profile\/modules\/custom\/uw_header_search\/images\/spacer.png\u0022 alt=\u0022Loading...\u0022 title=\u0022Loading\u0022 \/\u003E","modalSize":{"type":"scale","width":1,"height":1},"modalOptions":{"opacity":0.98,"background-color":"#252525"},"animation":"fadeIn","animationSpeed":"slow","throbberTheme":"CToolsThrobber"},"ckeditor_socialmedia":{"twitter_shell_background":"000000","twitter_shell_foreground":"ffffff","twitter_tweets_background":"ffffff","twitter_tweets_foreground":"000000","twitter_tweets_links":"0033ff","facebook_colorscheme":"light","livestream_color":"e7e7e7","livestream_icon_color":"777777","livestream_icon_color_over":"888888"}});
//--><!]]>
</script>
  <!--[if lte IE 7]><script src="/food-services-information/profiles/uw_base_profile/themes/uw_core_theme/scripts/iconfont.lte-ie7.js"></script><![endif]-->
  <!--[if IE 7]><link rel="stylesheet" type="text/css" href="/food-services-information/profiles/uw_base_profile/themes/uw_core_theme/css/ie7.css"><![endif]-->
      <script>
      (function(i,s,o,g,r,a,m){i['GoogleAnalyticsObject']=r;i[r]=i[r]||function(){
      (i[r].q=i[r].q||[]).push(arguments)},i[r].l=1*new Date();a=s.createElement(o),
      m=s.getElementsByTagName(o)[0];a.async=1;a.src=g;m.parentNode.insertBefore(a,m)
      })(window,document,'script','//www.google-analytics.com/analytics.js','ga');
      ga('create', 'UA-39675622-4', 'auto', {'name': 'tracker0'});
ga('tracker0.send', 'pageview');
    </script>
      </head>
<body class="html not-front not-logged-in one-sidebar sidebar-first page-locations-and-hours page-locations-and-hours-daily-menu i18n-en org_default" >
<!--[if lt IE 7]><div id="ie6message">Your version of Internet Explorer web browser is insecure, not supported by Microsoft, and does not work with this web site. Please use one of these links to upgrade to a modern web browser: <a href="http://www.mozilla.org/firefox/">Firefox</a>, <a href="http://www.google.com/chrome">Google Chrome</a>, <a href="http://windows.microsoft.com/en-US/internet-explorer/products/ie/home">Internet Explorer</a>.</div><![endif]-->
    <div class="region region-page-top">
    <noscript aria-hidden="true"><iframe src="https://www.googletagmanager.com/ns.html?id=GTM-M9XLVF" height="0" width="0" style="display:none;visibility:hidden"></iframe></noscript>
  </div>
  <div class="breakpoint"></div>
<div id="site" class="page with-navigation uw-site">
  <div class="uw-site--inner">
    <div class="uw-section--inner">
      <nav id="skip" class="skip" aria-label="Skip links">
        <a href="#main" class="element-invisible element-focusable uw-site--element__invisible uw-site--element__focusable">Skip to main</a>
        <a href="#footer" class="element-invisible element-focusable uw-site--element__invisible uw-site--element__focusable">Skip to footer</a>
      </nav>
    </div>
    <header id="header" class="uw-header--global">
            <div class="uw-section--inner">
        <div id="uw-header" class="uw-header">
  <div id="uw-header-content" class="uw-header--content">
          <div id="uw-header-logo" class="uw-header--logo">
        <a id="uw-logo" class="uw-logo" href="//uwaterloo.ca/">University of Waterloo</a>
      </div>
              <nav class="nav-university uw-header--nav__university" aria-label="University">
        <ul class="global-menu">
          <li><a href="https://uwaterloo.ca/admissions/">Admissions</a></li>
          <li><a href="https://uwaterloo.ca/about/">About Waterloo</a></li>
          <li><a href="https://uwaterloo.ca/faculties-academics/">Faculties &amp; academics</a></li>
          <li><a href="https://uwaterloo.ca/offices-services/">Offices &amp; services</a></li>
          <li><a href="https://uwaterloo.ca/support/">Support Waterloo</a></li>
          <li><a href="https://uwaterloo.ca/coronavirus/">COVID-19</a></li>
        </ul>
      </nav>
        <div id="uw-header-buttons" class="uw-header--buttons non_generic_header">
      <div id="uw-header-search-button" class="uw-header--buttons__search" role="search">
        <a href="/food-services-information/search_modal/nojs" class="ctools-use-modal search-button" aria-expanded="false"><span class="ifdsu fdsu-search-2"></span>Search</a>
      </div>
      <nav id="block-responsive-menu-combined-responsive-menu-combined" class="rmc-nav block block-responsive-menu-combined block-odd" aria-label="Main">
  <form autocomplete="off">
    <input type="checkbox" id="rmc-nav__checkbox" class="rmc-nav__checkbox element-invisible" />
    <label for="rmc-nav__checkbox" class="rmc-nav__navigation-button navigation-button">
      <span class="navigation-button__text">Menu</span>
      <span class="navigation-button__lines"></span>
    </label>
    <div class="rmc-nav__content-wrapper">
      <div role="tablist" aria-owns="tab-main-menu tab-menu-uw-menu-global-header" class="responsive-nav-menu"><div role="tab" aria-controls="tabpanel-main-menu" class="tab tab-2">
<input type="radio" id="tab-main-menu" name="tab-group-responsive_menu_combined" class="element-invisible" checked />
<label id="tab-label-main-menu" for="tab-main-menu">This site</label>
<div role="tabpanel" id="tabpanel-main-menu" aria-labelledby="tab-label-main-menu" class="content">
<ul id="submenu-490" class="menu"><li class="first leaf uw-food-services-home mid-490"><a href="/food-services-information/" title="">UW Food Services home</a></li>
<li class="expanded locations-and-hours mid-3418"><a href="/food-services-information/locations-and-hours">Locations and hours</a><ul id="submenu-3420" class="sub-nav "><li class="first last leaf on-campus-locations mid-3420"><a href="/food-services-information/locations-and-hours/on-campus-locations">On-campus locations</a></li>
</ul>
</li>
<li class="last leaf daily-menu mid-3300"><a href="/food-services-information/locations-and-hours/daily-menu" class="active">Daily menu</a></li>
</ul>
</div>
</div>
<div role="tab" aria-controls="tabpanel-menu-uw-menu-global-header" class="tab tab-2">
<input type="radio" id="tab-menu-uw-menu-global-header" name="tab-group-responsive_menu_combined" class="element-invisible" />
<label id="tab-label-menu-uw-menu-global-header" for="tab-menu-uw-menu-global-header">UWaterloo</label>
<div role="tabpanel" id="tabpanel-menu-uw-menu-global-header" aria-labelledby="tab-label-menu-uw-menu-global-header" class="content">
<ul id="submenu-2438" class="menu"><li class="first leaf admissions mid-2438"><a href="https://uwaterloo.ca/admissions" title="">Admissions</a></li>
<li class="leaf about-waterloo mid-2439"><a href="https://uwaterloo.ca/about" title="">About Waterloo</a></li>
<li class="leaf faculties-academics mid-2437"><a href="https://uwaterloo.ca/faculties-academics" title="">Faculties &amp; academics</a></li>
<li class="leaf offices-services mid-2436"><a href="https://uwaterloo.ca/offices-services" title="">Offices &amp; services</a></li>
<li class="leaf support-waterloo mid-2435"><a href="https://uwaterloo.ca/support" title="">Support Waterloo</a></li>
<li class="last leaf covid-19 mid-3328"><a href="https://uwaterloo.ca/coronavirus" title="">COVID-19</a></li>
</ul>
</div>
</div>
</div>
    </div>
  </form>
</nav>
    </div>
  </div>
</div>
      </div>
    </header>
    <div id="site--offcanvas" class="uw-site--off-canvas non_generic_header">
      <div class="uw-section--inner">
              </div>
    </div>
          <div id="site-colors" class="uw-site--colors">
        <div class="uw-section--inner">
          <div class="uw-site--cbar">
            <div class="uw-site--c1 uw-cbar"></div>
            <div class="uw-site--c2 uw-cbar"></div>
            <div class="uw-site--c3 uw-cbar"></div>
            <div class="uw-site--c4 uw-cbar"></div>
          </div>
        </div>
      </div>
        <div id="site-header" class="uw-site--header" role="region" aria-label="Site title">
      <div class="uw-section--inner">
        <a href="/food-services-information/" title="UW Food Services" rel="home">
          UW Food Services                  </a>
      </div>
    </div>
    <div class="uw-header--banner__alt">
      <div class="uw-section--inner">
              </div><!-- /uw-headeranner__alt -->
    </div>
    <div id="main" class="uw-site--main" role="main">
      <div class="uw-section--inner">
        <nav id="site-navigation-wrapper" class="uw-site-navigation--wrapper" aria-label="Site">
          <div id="site-specific-nav" class="uw-site-navigation--specific">
            <div id="site-navigation" class="uw-site-navigation">
                <div class="region region-sidebar-first">
    <div id="main-menu" class="site-menu">
  <ul class="menu"><li class="first leaf uw-food-services-home mid-490"><a href="/food-services-information/" title="">UW Food Services home</a></li>
<li class="collapsed locations-and-hours mid-3418"><a href="/food-services-information/locations-and-hours">Locations and hours</a></li>
<li class="last leaf active-trail daily-menu mid-3300"><a href="/food-services-information/locations-and-hours/daily-menu" class="active-trail active">Daily menu</a></li>
</ul></div>
  </div>
            </div>
          </div>
        </nav>
        <div class="uw-site--main-top">
          <div class="uw-site--banner">
                      </div>
          <div class="uw-site--messages">
                      </div>
          <div class="uw-site--help">
                      </div>
          <div class="uw-site--breadcrumb">
            <nav aria-label="Breadcrumb" class="breadcrumb"><ol><li><a href="/food-services-information/">UW Food Services</a></li></ol></nav>          </div>
          <div class="uw-site--title">
                        <h1>Daily menu</h1>
          </div>
        </div>
        <!-- when logged in -->
                  <div class="node-tabs uw-site-admin--tabs"></div>
                        <div class="uw-site-main--content">
          <div id="content" class="uw-site-content">
              <div class="region region-content">
    <div id="block-views-558d0d774f41d07721d646509e145104" class="block block-views block-odd">

    <h2>Dietary types legend</h2>
  
  <div class="content">
    <div class="view view-uw-dm-dietary-types-legend view-id-uw_dm_dietary_types_legend view-display-id-dietary_types_legend view-dom-id-dee24df342b3a59d679b8d700d17af58">
        
  
  
      <div class="view-content">
        <div class="views-row views-row-1 views-row-odd views-row-first clearfix">
    <div id="taxonomy-term-394" class="taxonomy-term vocabulary-uw-fs-dietary-types">

      <h2><a href="/food-services-information/dietary-types/halal">Halal</a></h2>
  
  <div class="content">
    <div class="field field-name-field-uw-fs-dietary-type-icon field-type-image field-label-hidden"><div class="field-items"><div class="field-item even"><img typeof="foaf:Image" src="https://uwaterloo.ca/food-services-information/sites/ca.food-services-information/files/styles/uw_fs_dm_diet_icon_style/public/halal-kevins-version.png?itok=jxFZCj6E" width="20" height="20" alt="Halal" /></div></div></div><span property="rdfs:label skos:prefLabel" content="Halal" class="rdf-meta element-hidden"></span>  </div>

</div>
  </div>
  <div class="views-row views-row-2 views-row-even clearfix">
    <div id="taxonomy-term-398" class="taxonomy-term vocabulary-uw-fs-dietary-types">

      <h2><a href="/food-services-information/dietary-types/made-without-dairy">Made without dairy</a></h2>
  
  <div class="content">
    <div class="field field-name-field-uw-fs-dietary-type-icon field-type-image field-label-hidden"><div class="field-items"><div class="field-item even"><img typeof="foaf:Image" src="https://uwaterloo.ca/food-services-information/sites/ca.food-services-information/files/styles/uw_fs_dm_diet_icon_style/public/dairy_logo.png?itok=Lsh2tArB" width="20" height="20" alt="made without dairy logo" /></div></div></div><span property="rdfs:label skos:prefLabel" content="Made without dairy" class="rdf-meta element-hidden"></span>  </div>

</div>
  </div>
  <div class="views-row views-row-3 views-row-odd clearfix">
    <div id="taxonomy-term-397" class="taxonomy-term vocabulary-uw-fs-dietary-types">

      <h2><a href="/food-services-information/dietary-types/made-without-gluten">Made without Gluten</a></h2>
  
  <div class="content">
    <div class="field field-name-field-uw-fs-dietary-type-icon field-type-image field-label-hidden"><div class="field-items"><div class="field-item even"><img typeof="foaf:Image" src="https://uwaterloo.ca/food-services-information/sites/ca.food-services-information/files/styles/uw_fs_dm_diet_icon_style/public/gluten_logo-01.png?itok=itM7X_ML" width="20" height="20" alt="Made without gluten logo" /></div></div></div><span property="rdfs:label skos:prefLabel" content="Made without Gluten" class="rdf-meta element-hidden"></span>  </div>

</div>
  </div>
  <div class="views-row views-row-4 views-row-even clearfix">
    <div id="taxonomy-term-395" class="taxonomy-term vocabulary-uw-fs-dietary-types">

      <h2><a href="/food-services-information/dietary-types/vegan">Vegan</a></h2>
  
  <div class="content">
    <div class="field field-name-field-uw-fs-dietary-type-icon field-type-image field-label-hidden"><div class="field-items"><div class="field-item even"><img typeof="foaf:Image" src="https://uwaterloo.ca/food-services-information/sites/ca.food-services-information/files/styles/uw_fs_dm_diet_icon_style/public/vegan_logo-01.png?itok=THaHG2GP" width="20" height="20" alt="Vegan logo" /></div></div></div><span property="rdfs:label skos:prefLabel" content="Vegan" class="rdf-meta element-hidden"></span>  </div>

</div>
  </div>
  <div class="views-row views-row-5 views-row-odd views-row-last clearfix">
    <div id="taxonomy-term-396" class="taxonomy-term vocabulary-uw-fs-dietary-types">

      <h2><a href="/food-services-information/dietary-types/vegetarian">Vegetarian</a></h2>
  
  <div class="content">
    <div class="field field-name-field-uw-fs-dietary-type-icon field-type-image field-label-hidden"><div class="field-items"><div class="field-item even"><img typeof="foaf:Image" src="https://uwaterloo.ca/food-services-information/sites/ca.food-services-information/files/styles/uw_fs_dm_diet_icon_style/public/vegetarian_logo-01.png?itok=YfDWy26K" width="20" height="20" alt="vegetarian logo" /></div></div></div><span property="rdfs:label skos:prefLabel" content="Vegetarian" class="rdf-meta element-hidden"></span>  </div>

</div>
  </div>
    </div>
  
  
  
  
  
  
</div>  </div>
</div>
<div id="block-system-main" class="block block-system block-even">

    
  <div class="content">
    <div class="view view-uw-fs-view-daily-menu view-id-uw_fs_view_daily_menu view-display-id-page view-dom-id-f7d3dca913ace67826f00a817ee5a444">
        
      <div class="view-filters">
      <form action="/food-services-information/locations-and-hours/daily-menu" method="get" id="views-exposed-form-uw-fs-view-daily-menu-page" accept-charset="UTF-8"><div><div class="views-exposed-form">
  <div class="views-exposed-widgets clearfix">
          <div id="edit-field-uw-fs-dm-date-value-wrapper" class="views-exposed-widget views-widget-filter-field_uw_fs_dm_date_value">
                  <label for="edit-field-uw-fs-dm-date-value">
            Date          </label>
                        <div class="views-widget">
          <div id="edit-field-uw-fs-dm-date-value-value-wrapper"><div id="edit-field-uw-fs-dm-date-value-value-inside-wrapper"><div  class="container-inline-date"><div class="form-item form-type-date-popup form-item-field-uw-fs-dm-date-value-value">
<fieldset class="fieldset-invisible"><legend></legend> <div id="edit-field-uw-fs-dm-date-value-value"  class="date-padding"><div class="form-item form-type-textfield form-item-field-uw-fs-dm-date-value-value-date">
  <label class="element-invisible" for="edit-field-uw-fs-dm-date-value-value-datepicker-popup-0">Date </label>
 <input type="text" id="edit-field-uw-fs-dm-date-value-value-datepicker-popup-0" name="field_uw_fs_dm_date_value[value][date]" value="2024-11-13" size="20" maxlength="30" class="form-text" /><div class="description"> E.g., 2025-06-22</div>

</div>
</div>
</fieldset></div>
</div></div></div>        </div>
              </div>
                    <div class="views-exposed-widget views-submit-button">
      <input type="submit" id="edit-submit-uw-fs-view-daily-menu" value="Apply" class="form-submit" />    </div>
      </div>
</div>
</div></form>    </div>
  
  
      <div class="view-content">
        <div class="views-row views-row-1 views-row-odd views-row-first views-row-last clearfix">
    <div id="node-2662" class="node node-uw-ct-daily-menu node-odd"  about="/food-services-information/content/daily-menu-2024-11-13" typeof="sioc:Item foaf:Document">
  <div class="node-inner">

          <h2><a href="/food-services-information/content/daily-menu-2024-11-13">Daily menu for 2024-11-13</a></h2>
    
    
    <div class="content_node">
    
<div class="paragraphs-items paragraphs-items-field-uw-fs-daily-menu paragraphs-items-field-uw-fs-daily-menu-full paragraphs-items-full">
  <div class="field field-name-field-uw-fs-daily-menu field-type-paragraphs field-label-hidden"><div class="field-items"><div class="field-item even"><div class="entity entity-paragraphs-item paragraphs-item-uw-fs-para-daily-menu">
  <div class="content">
    <li class="dm-location">
    The Market     </li>
    <ul class="dm-whole-outlet">
<div class="paragraphs-items paragraphs-items-field-uw-fs-dm-meal-types paragraphs-items-field-uw-fs-dm-meal-types-full paragraphs-items-full">
  <div class="field field-name-field-uw-fs-dm-meal-types field-type-paragraphs field-label-hidden"><div class="field-items"><div class="field-item even"><div class="entity entity-paragraphs-item paragraphs-item-uw-fs-dm-daily-outlet-menu">
  <div class="content">
    <li class="dm-menu-type"><div class="field field-name-field-uw-fs-dm-meal-type field-type-taxonomy-term-reference field-label-hidden"><div class="field-items"><div class="field-item even">Hot Dish</div></div></div></li>
    <ul class="dm-menus">
                <li class="dm-menu-item">
            <span>
            <img typeof="foaf:Image" src="https://uwaterloo.ca/food-services-information/sites/ca.food-services-information/files/styles/uw_fs_dm_diet_icon_style/public/halal-kevins-version.png?itok=jxFZCj6E" width="20" height="20" alt="" title="Halal" />            <a href="/food-services-information/locations-and-hours/daily-menu/chicken-parmesan">Chicken Parmesan</a>            </span>
          </li>
                    <li class="dm-menu-item">
            <span>
            <img typeof="foaf:Image" src="https://uwaterloo.ca/food-services-information/sites/ca.food-services-information/files/styles/uw_fs_dm_diet_icon_style/public/halal-kevins-version.png?itok=jxFZCj6E" width="20" height="20" alt="" title="Halal" />            <a href="/food-services-information/locations-and-hours/daily-menu/lamb-curry-0">Lamb curry</a>            </span>
          </li>
                    <li class="dm-menu-item">
            <span>
            <img typeof="foaf:Image" src="https://uwaterloo.ca/food-services-information/sites/ca.food-services-information/files/styles/uw_fs_dm_diet_icon_style/public/vegetarian_logo-01.png?itok=YfDWy26K" width="20" height="20" alt="" title="Vegetarian" />            <a href="/food-services-information/locations-and-hours/daily-menu/mushroom-risotto">Mushroom Risotto</a>            </span>
          </li>
                    <li class="dm-menu-item">
            <span>
            <img typeof="foaf:Image" src="https://uwaterloo.ca/food-services-information/sites/ca.food-services-information/files/styles/uw_fs_dm_diet_icon_style/public/vegetarian_logo-01.png?itok=YfDWy26K" width="20" height="20" alt="" title="Vegetarian" />            <a href="/food-services-information/locations-and-hours/daily-menu/sweet-chili-cauliflower-wings">Sweet Chili Cauliflower Wings</a>            </span>
          </li>
                    <li class="dm-menu-item">
            <span>
            <img typeof="foaf:Image" src="https://uwaterloo.ca/food-services-information/sites/ca.food-services-information/files/styles/uw_fs_dm_diet_icon_style/public/halal-kevins-version.png?itok=jxFZCj6E" width="20" height="20" alt="" title="Halal" /><img typeof="foaf:Image" src="https://uwaterloo.ca/food-services-information/sites/ca.food-services-information/files/styles/uw_fs_dm_diet_icon_style/public/dairy_logo.png?itok=Lsh2tArB" width="20" height="20" alt="" title="Made without dairy" />            <a href="/food-services-information/locations-and-hours/daily-menu/bang-bang-shrimp-pasta">Bang Bang Shrimp Pasta</a>            </span>
          </li>
              </ul>
  </div>
</div>
</div><div class="field-item odd"><div class="entity entity-paragraphs-item paragraphs-item-uw-fs-dm-daily-outlet-menu">
  <div class="content">
    <li class="dm-menu-type"><div class="field field-name-field-uw-fs-dm-meal-type field-type-taxonomy-term-reference field-label-hidden"><div class="field-items"><div class="field-item even">Creation Station</div></div></div></li>
    <ul class="dm-menus">
                <li class="dm-menu-item">
            <span>
                        <a href="/food-services-information/locations-and-hours/daily-menu/build-your-own-pasta-bowl">Build Your Own Pasta Bowl</a>            </span>
          </li>
              </ul>
  </div>
</div>
</div><div class="field-item even"><div class="entity entity-paragraphs-item paragraphs-item-uw-fs-dm-daily-outlet-menu">
  <div class="content">
    <li class="dm-menu-type"><div class="field field-name-field-uw-fs-dm-meal-type field-type-taxonomy-term-reference field-label-hidden"><div class="field-items"><div class="field-item even">The Carvery Lunch</div></div></div></li>
    <ul class="dm-menus">
                <li class="dm-menu-item">
            <span>
                        <a href="/food-services-information/locations-and-hours/daily-menu/meatball-sub">Meatball Sub</a>            </span>
          </li>
              </ul>
  </div>
</div>
</div><div class="field-item odd"><div class="entity entity-paragraphs-item paragraphs-item-uw-fs-dm-daily-outlet-menu">
  <div class="content">
    <li class="dm-menu-type"><div class="field field-name-field-uw-fs-dm-meal-type field-type-taxonomy-term-reference field-label-hidden"><div class="field-items"><div class="field-item even">The Carvery Dinner</div></div></div></li>
    <ul class="dm-menus">
                <li class="dm-menu-item">
            <span>
                        <a href="/food-services-information/locations-and-hours/daily-menu/herb-roasted-chicken">Herb Roasted Chicken </a>            </span>
          </li>
              </ul>
  </div>
</div>
</div></div></div></div>
</ul>
  </div>
</div>
</div><div class="field-item odd"><div class="entity entity-paragraphs-item paragraphs-item-uw-fs-para-daily-menu">
  <div class="content">
    <li class="dm-location">
    Mudie’s  - Village 1 | Closed for term    </li>
    <ul class="dm-whole-outlet">
<div class="paragraphs-items paragraphs-items-field-uw-fs-dm-meal-types paragraphs-items-field-uw-fs-dm-meal-types-full paragraphs-items-full">
  <div class="field field-name-field-uw-fs-dm-meal-types field-type-paragraphs field-label-hidden"><div class="field-items"><div class="field-item even"><div class="entity entity-paragraphs-item paragraphs-item-uw-fs-dm-daily-outlet-menu">
  <div class="content">
    <li class="dm-menu-type"><div class="field field-name-field-uw-fs-dm-meal-type field-type-taxonomy-term-reference field-label-hidden"><div class="field-items"><div class="field-item even">Hot Dish - Taylor Swift The Eats Tour Menu</div></div></div></li>
    <ul class="dm-menus">
                <li class="dm-menu-item">
            <span>
                        <a href="/food-services-information/locations-and-hours/daily-menu/debut-nashville-bbq-ribs">Debut Nashville BBQ Ribs</a>            </span>
          </li>
                    <li class="dm-menu-item">
            <span>
                        <a href="/food-services-information/locations-and-hours/daily-menu/lover-marry-me-chicken">Lover Marry Me Chicken</a>            </span>
          </li>
                    <li class="dm-menu-item">
            <span>
                        <a href="/food-services-information/locations-and-hours/daily-menu/fearless-american-cheddar-macaroni-and-cheese">Fearless American Cheddar Macaroni and Cheese</a>            </span>
          </li>
                    <li class="dm-menu-item">
            <span>
                        <a href="/food-services-information/locations-and-hours/daily-menu/folklore-vegetarian-cottage-pie">Folklore Vegetarian Cottage Pie</a>            </span>
          </li>
                    <li class="dm-menu-item">
            <span>
                        <a href="/food-services-information/locations-and-hours/daily-menu/speak-now-spicy-eggplant">Speak Now Spicy Eggplant</a>            </span>
          </li>
                    <li class="dm-menu-item">
            <span>
                        <a href="/food-services-information/locations-and-hours/daily-menu/evermore-coney-island-cheese-fries">Evermore Coney Island Cheese Fries</a>            </span>
          </li>
                    <li class="dm-menu-item">
            <span>
                        <a href="/food-services-information/locations-and-hours/daily-menu/tortured-poets-department-rice-pilaf">The Tortured Poets Department Rice Pilaf</a>            </span>
          </li>
                    <li class="dm-menu-item">
            <span>
                        <a href="/food-services-information/locations-and-hours/daily-menu/reputation-call-it-what-you-want-vegetable-medley">Reputation Call It What You Want Vegetable Medley</a>            </span>
          </li>
              </ul>
  </div>
</div>
</div><div class="field-item odd"><div class="entity entity-paragraphs-item paragraphs-item-uw-fs-dm-daily-outlet-menu">
  <div class="content">
    <li class="dm-menu-type"><div class="field field-name-field-uw-fs-dm-meal-type field-type-taxonomy-term-reference field-label-hidden"><div class="field-items"><div class="field-item even">Induction Station</div></div></div></li>
    <ul class="dm-menus">
                <li class="dm-menu-item">
            <span>
                        <a href="/food-services-information/locations-and-hours/daily-menu/build-your-own-pasta-bowl">Build Your Own Pasta Bowl</a>            </span>
          </li>
              </ul>
  </div>
</div>
</div><div class="field-item even"><div class="entity entity-paragraphs-item paragraphs-item-uw-fs-dm-daily-outlet-menu">
  <div class="content">
    <li class="dm-menu-type"><div class="field field-name-field-uw-fs-dm-meal-type field-type-taxonomy-term-reference field-label-hidden"><div class="field-items"><div class="field-item even">The Carvery Lunch</div></div></div></li>
    <ul class="dm-menus">
                <li class="dm-menu-item">
            <span>
                        <a href="/food-services-information/locations-and-hours/daily-menu/foot-long-hot-dog">Foot Long Hot Dog</a>            </span>
          </li>
                    <li class="dm-menu-item">
            <span>
                        <a href="/food-services-information/locations-and-hours/daily-menu/vegan-caprese-basil-and-baby-spinach-sourdough">Vegan Caprese with Basil and Baby Spinach on Sourdough</a>            </span>
          </li>
              </ul>
  </div>
</div>
</div><div class="field-item odd"><div class="entity entity-paragraphs-item paragraphs-item-uw-fs-dm-daily-outlet-menu">
  <div class="content">
    <li class="dm-menu-type"><div class="field field-name-field-uw-fs-dm-meal-type field-type-taxonomy-term-reference field-label-hidden"><div class="field-items"><div class="field-item even">The Carvery Dinner</div></div></div></li>
    <ul class="dm-menus">
                <li class="dm-menu-item">
            <span>
                        <a href="/food-services-information/locations-and-hours/daily-menu/piri-piri-chicken-drums">Piri Piri Chicken Drums</a>            </span>
          </li>
              </ul>
  </div>
</div>
</div></div></div></div>
</ul>
  </div>
</div>
</div><div class="field-item even"><div class="entity entity-paragraphs-item paragraphs-item-uw-fs-para-daily-menu">
  <div class="content">
    <li class="dm-location">
    REVelation - Ron Eydt Village | Closed for term    </li>
    <ul class="dm-whole-outlet">
<div class="paragraphs-items paragraphs-items-field-uw-fs-dm-meal-types paragraphs-items-field-uw-fs-dm-meal-types-full paragraphs-items-full">
  <div class="field field-name-field-uw-fs-dm-meal-types field-type-paragraphs field-label-hidden"><div class="field-items"><div class="field-item even"><div class="entity entity-paragraphs-item paragraphs-item-uw-fs-dm-daily-outlet-menu">
  <div class="content">
    <li class="dm-menu-type"><div class="field field-name-field-uw-fs-dm-meal-type field-type-taxonomy-term-reference field-label-hidden"><div class="field-items"><div class="field-item even">Hot Dish</div></div></div></li>
    <ul class="dm-menus">
                <li class="dm-menu-item">
            <span>
            <img typeof="foaf:Image" src="https://uwaterloo.ca/food-services-information/sites/ca.food-services-information/files/styles/uw_fs_dm_diet_icon_style/public/vegan_logo-01.png?itok=THaHG2GP" width="20" height="20" alt="" title="Vegan" />            <a href="/food-services-information/locations-and-hours/daily-menu/vegetable-samosa">Vegetable Samosa</a>            </span>
          </li>
                    <li class="dm-menu-item">
            <span>
            <img typeof="foaf:Image" src="https://uwaterloo.ca/food-services-information/sites/ca.food-services-information/files/styles/uw_fs_dm_diet_icon_style/public/halal-kevins-version.png?itok=jxFZCj6E" width="20" height="20" alt="" title="Halal" />            <a href="/food-services-information/locations-and-hours/daily-menu/buffalo-chicken-lasagna">Buffalo Chicken Lasagna</a>            </span>
          </li>
              </ul>
  </div>
</div>
</div><div class="field-item odd"><div class="entity entity-paragraphs-item paragraphs-item-uw-fs-dm-daily-outlet-menu">
  <div class="content">
    <li class="dm-menu-type"><div class="field field-name-field-uw-fs-dm-meal-type field-type-taxonomy-term-reference field-label-hidden"><div class="field-items"><div class="field-item even">Induction Station</div></div></div></li>
    <ul class="dm-menus">
                <li class="dm-menu-item">
            <span>
                        <a href="/food-services-information/locations-and-hours/daily-menu/build-your-own-noodle-bowl">Build Your Own Noodle Bowl</a>            </span>
          </li>
              </ul>
  </div>
</div>
</div><div class="field-item even"><div class="entity entity-paragraphs-item paragraphs-item-uw-fs-dm-daily-outlet-menu">
  <div class="content">
    <li class="dm-menu-type"><div class="field field-name-field-uw-fs-dm-meal-type field-type-taxonomy-term-reference field-label-hidden"><div class="field-items"><div class="field-item even">The Carvery Lunch</div></div></div></li>
    <ul class="dm-menus">
                <li class="dm-menu-item">
            <span>
            <img typeof="foaf:Image" src="https://uwaterloo.ca/food-services-information/sites/ca.food-services-information/files/styles/uw_fs_dm_diet_icon_style/public/dairy_logo.png?itok=Lsh2tArB" width="20" height="20" alt="" title="Made without dairy" />            <a href="/food-services-information/locations-and-hours/daily-menu/pork-belly-bao-0">Pork Belly Bao</a>            </span>
          </li>
                    <li class="dm-menu-item">
            <span>
                        <a href="/food-services-information/locations-and-hours/daily-menu/mac-and-cheese-grilled-cheese">Mac and Cheese Grilled Cheese </a>            </span>
          </li>
              </ul>
  </div>
</div>
</div><div class="field-item odd"><div class="entity entity-paragraphs-item paragraphs-item-uw-fs-dm-daily-outlet-menu">
  <div class="content">
    <li class="dm-menu-type"><div class="field field-name-field-uw-fs-dm-meal-type field-type-taxonomy-term-reference field-label-hidden"><div class="field-items"><div class="field-item even">The Carvery Dinner</div></div></div></li>
    <ul class="dm-menus">
          </ul>
  </div>
</div>
</div></div></div></div>
</ul>
  </div>
</div>
</div></div></div></div>
<span property="dc:title" content="Daily menu for 2024-11-13" class="rdf-meta element-hidden"></span>      <br><hr>
      <div class="dm-footer-title">
              </div>
      <br>
      <div>
              </div>

    </div>

    
          <div class="links"></div>
    
  </div> <!-- /node-inner -->
</div> <!-- /node-->

  </div>
    </div>
  
  
  
  
  
  
</div>  </div>
</div>
<div id="block-uw-social-media-sharing-social-media-block" class="block block-uw-social-media-sharing block-odd">

    
  <div class="content">
    <div class="item-list"><ul class="share-buttons"><li class="first"><a href="https://www.facebook.com/sharer/sharer.php?u=https%3A//uwaterloo.ca/food-services-information/locations-and-hours/daily-menu%3Futm_medium%3Dshareblock&amp;t=Daily%20menu"><img alt="Share via Facebook" src="/food-services-information/profiles/uw_base_profile/modules/custom/uw_social_media_sharing/images/Facebook.png"></a></li>
<li><a href="https://twitter.com/intent/tweet?source=https%3A//uwaterloo.ca/food-services-information/locations-and-hours/daily-menu%3Futm_medium%3Dshareblock&amp;text=Daily%20menu%3A%20https%3A//uwaterloo.ca/food-services-information/locations-and-hours/daily-menu%3Futm_medium%3Dshareblock"><img alt="Share via Twitter" src="/food-services-information/profiles/uw_base_profile/modules/custom/uw_social_media_sharing/images/Twitter.png"></a></li>
<li><a href="https://plus.google.com/share?url=https%3A//uwaterloo.ca/food-services-information/locations-and-hours/daily-menu%3Futm_medium%3Dshareblock"><img alt="Share via Google+" src="/food-services-information/profiles/uw_base_profile/modules/custom/uw_social_media_sharing/images/Google+.png"></a></li>
<li><a href="http://www.linkedin.com/shareArticle?mini=true&amp;url=https%3A//uwaterloo.ca/food-services-information/locations-and-hours/daily-menu%3Futm_medium%3Dshareblock&amp;title=Daily%20menu&amp;source=https%3A//uwaterloo.ca/food-services-information/locations-and-hours/daily-menu%3Futm_medium%3Dshareblock"><img alt="Share via LinkedIn" src="/food-services-information/profiles/uw_base_profile/modules/custom/uw_social_media_sharing/images/LinkedIn.png"></a></li>
<li class="last"><a href="/food-services-information/forward?path=locations-and-hours/daily-menu" rel="nofollow"><img alt="Share via Email" src="/food-services-information/profiles/uw_base_profile/modules/custom/uw_social_media_sharing/images/Email.png"></a></li>
</ul></div>  </div>
</div>
  </div>
          </div><!--/main-content-->
                                                            </div>
      </div><!--/section inner-->
    </div><!--/site main-->
    <div id="footer" class="uw-footer" role="contentinfo">
      <div id="uw-site-share" class="uw-site-share">
        <div class="uw-section--inner">
          <div class="uw-section-share"></div>
          <ul class="uw-site-share-top">
            <li class="uw-site-share--button__top">
              <a href="#main" id="uw-top-button" class="uw-top-button">
                <span class="ifdsu fdsu-arrow"></span>
                <span class="uw-footer-top-word">TOP</span>
              </a>
            </li>
            <li class="uw-site-share--button__share">
              <a href="#uw-site-share" class="uw-footer-social-button">
                <span class="ifdsu fdsu-share"></span>
                <span class="uw-footer-share-word">Share</span>
              </a>
            </li>
          </ul>
        </div>
      </div>
      <div id="site-footer" class="uw-site-footer site-footer-toggle open-site-footer">
  <div class="uw-section--inner">
    <div class="uw-site-footer1">
      <div class="uw-site-footer1--logo-dept">
                          <a href="https://uwaterloo.ca"><img src="https://uwaterloo.ca/brand/sites/ca.brand/files/uwaterloo_logo.png" alt="University of Waterloo" /></a>
              </div>
      <div class="uw-site-footer1--contact">
        <ul class="uw-footer-social">
          
          
          
          
          
                  </ul>
      </div>
    </div>
          <div class="uw-site-footer2">
          <div class="region region-site-footer">
    <div id="block-uw-nav-site-footer-site-footer" class="block block-uw-nav-site-footer block-even">

    
  <div class="content">
    <div class="field field-name-field-body-no-summary field-type-text-long field-label-hidden"><div class="field-items"><div class="field-item even"><div class="fcol three-a-1">
	
</div>
</div></div></div>  </div>
</div>
  </div>
      </div>
      </div>
</div>
      <div class="uw-site-footer--global non_generic_footer">
    <div class="uw-section--inner">
        <div class="uw-site-flex">
            <div id="block-uw-nav-global-footer-footer-1" class="block block-uw-nav-global-footer contextual-links-region block-odd footer-1">
                                    <div id="uw-footer-address" title="//uwaterloo.ca/" typeof="v:VCard">
                        <div class="element-hidden">
                            <div property="v:fn">University of Waterloo</div>
                            <div data-rel="v:org">
                                <div property="v:organisation-name">University of Waterloo</div>
                            </div>
                            <div data-rel="v:geo">
                                <div property="v:latitude">43.471468</div>
                                <div property="v:longitude">-80.544205</div>
                            </div>
                        </div>
                        <div data-rel="v:adr">
                            <div property="v:street-address">200 University Avenue West</div>
                            <div>
                                <span property="v:locality">Waterloo</span>,
                                <span property="v:region">ON</span>,
                                <span property="v:country-name">Canada</span>&nbsp;
                                <span property="v:postal-code">N2L 3G1</span>
                            </div>
                        </div>
                        <div class="uw-footer-phone" data-rel="v:tel">
                            <a href="tel:+1-519-888-4567" property="rdf:value">+1 519 888 4567</a>
                        </div>
                    </div>
                            </div>
            <div id="block-uw-nav-global-footer-footer-2" class="block block-uw-nav-global-footer contextual-links-region block-even footer-2">
                                    <ul class="global-menu">
                        <li><a href="//uwaterloo.ca/about/contact-us">Contact Waterloo</a></li>
                        <li><a href="//uwaterloo.ca/map/">Maps &amp; Directions</a></li>
                        <li><a href="//uwaterloo.ca/watsafe/">WatSAFE</a></li>
                        <li><a href="//uwaterloo.ca/human-resources/accessibility">Accessibility</a></li>
                        <li><a href="//uwaterloo.ca/privacy/">Privacy</a></li>
                        <li><a href="//uwaterloo.ca/copyright">Copyright</a></li>
                        <li><a href="//uwaterloo.ca/news/">News</a></li>
                        <li><a href="//uwaterloo.ca/careers/">Careers</a></li>
                        <li><a href="//uwaterloo.ca/about/contact-us/contact-form">Feedback</a></li>
                    </ul>
                            </div>
            <div id="block-uw-nav-global-footer-footer-3" class="block block-uw-nav-global-footer contextual-links-region block-odd footer-3">
                                    <div class="uw-footer-social-media">
                        <ul class="uw-footer-social">
                            <li><a href="https://www.facebook.com/university.waterloo" aria-label="facebook"><span class="ifdsu fdsu-facebook"></span></a></li>
                            <li><a href="https://twitter.com/uWaterloo" aria-label="twitter"><span class="ifdsu fdsu-twitter"></span></a></li>
                            <li><a href="https://www.youtube.com/uwaterloo" aria-label="youtube"><span class="ifdsu fdsu-youtube"></span></a></li>
                            <li><a href="https://instagram.com/uofwaterloo/" aria-label="instagram"><span class="ifdsu fdsu-instagram"></span></a></li>
                            <li><a href="https://www.linkedin.com/school/uwaterloo" aria-label="linkedin"><span class="ifdsu fdsu-linkedin"></span></a></li>
                        </ul>
                        <div class="uw-footer-social-directory"><a href="https://uwaterloo.ca/social-media/">@uwaterloo social directory</a></div>
                    </div>
                            </div>

            <div id="block-uw-nav-global-footer-footer-4" class="footer-4 non_generic_footer">
                                <div class="uw-territorial">
    <p>The University of Waterloo acknowledges that much of our work takes place on the traditional territory of the Neutral, Anishinaabeg, and Haudenosaunee peoples. Our main campus is situated on the Haldimand Tract, the land granted to the Six Nations that includes six miles on each side of the Grand River. Our active work toward reconciliation takes place across our campuses through research, learning, teaching, and community building, and is co-ordinated within the <a href="https://uwaterloo.ca/indigenous">Office of Indigenous Relations</a>.</p>
</div>
                                <div class="uw-footer-content">
                    <div id="cas_login"><a href="https://uwaterloo.ca/food-services-information/cas?destination=locations-and-hours/daily-menu%3Ffield_uw_fs_dm_date_value%255Bvalue%255D%255Bdate%255D%3D2024-11-13">Log in</a></div>
                </div>
            </div>
        </div>
    </div>
</div>
    </div>
  </div>
</div><!--/site-->
<div class="ie-resize-fix"></div>
  <script src="https://uwaterloo.ca/food-services-information/sites/ca.food-services-information/files/js/js_Fz6RHDXdmlpU-bbsf90QfGekbSok1snXaSs3DsAnHBo.js"></script>
<script>
<!--//--><![CDATA[//><!--
window.eu_cookie_compliance_cookie_name = "";
//--><!]]>
</script>
<script src="https://uwaterloo.ca/food-services-information/sites/ca.food-services-information/files/js/js_b5uBqrfPrs_UEmgBeVFSOcXgjdijNE3mS-ZnwQ0jdnU.js"></script>
</body>
</html>`

const cheerio1 = cheerio.load(htmlString);
const menuHtml = cheerio1('div.node-inner').html();

const cheerio2 = cheerio.load(menuHtml);

interface MenuItem {
    name: string;
    dietary: string[];
}

interface MealType {
    type: string;
    items: MenuItem[];
}

interface Location {
    name: string;
    mealTypes: MealType[];
}

interface MenuData {
    date: string;
    locations: Location[];
}

const menuData: MenuData = {
    date: '',
    locations: []
};

// Extract the date
menuData.date = cheerio2('h2 a').text().replace('Daily menu for ', '').trim();

// Extract multiple locations
// Iterate through each location section
cheerio2('.entity-paragraphs-item.paragraphs-item-uw-fs-para-daily-menu').each((i, locationEl) => {
    const $locationEl = cheerio2(locationEl);
    const locationName = $locationEl.find('.dm-location').text().trim();
    
    const locationData: Location = {
        name: locationName,
        mealTypes: []
    };

    // Iterate through each meal type section within this location
    $locationEl.find('.entity-paragraphs-item.paragraphs-item-uw-fs-dm-daily-outlet-menu').each((j, mealEl) => {
        const $mealEl = cheerio2(mealEl);
        const mealType = $mealEl.find('.dm-menu-type .field-item').text().trim();
        const menuItems: MenuItem[] = [];

        $mealEl.find('.dm-menus .dm-menu-item').each((k, itemEl) => {
            const $itemEl = cheerio2(itemEl);
            const itemName = $itemEl.find('a').text().trim();
            const dietaryInfo: string[] = [];

            $itemEl.find('img').each((l, imgEl) => {
                const dietTitle = cheerio2(imgEl).attr('title');
                if (dietTitle) {
                    dietaryInfo.push(dietTitle);
                }
            });

            menuItems.push({
                name: itemName,
                dietary: dietaryInfo
            });
        });

        locationData.mealTypes.push({
            type: mealType,
            items: menuItems
        });
    });

    menuData.locations.push(locationData);
});



console.log(JSON.stringify(menuData));